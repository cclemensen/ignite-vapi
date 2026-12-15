import {
  DEFAULT_THREAD_ID,
  chatRequestSchema,
  contextFingerprint,
  renderContextDelta,
  type ChatChunk,
  type KnowledgeSource,
} from '@ignite/agent-contract';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { buildVariableValues, normalizePageContext } from '../context-boot.js';
import { withFreshImages } from '../help-images.js';
import { verifyHostToken } from '../identity.js';
import { addNote, replyAsUser, toIntercomHtml } from '../intercom.js';
import { searchKnowledge } from '../knowledge.js';
import { featureEnabled } from '../registry.js';
import { appendTranscript, createSession, getSession, getThread, linkChatId, recordSources, touch, type Session } from '../sessions.js';
import { runEscalateToHuman, runGetContext, runQueryRallioAccount } from '../tools.js';
import { buildMessage, streamChatTurn, type VapiChatMessage } from '../vapi.js';
import { invalidRequest } from './errors.js';

const HEARTBEAT_MS = 15_000;

/** Told to the AI once per open team thread, so it defers to the teammate on that issue. */
const TEAM_THREAD_NOTICE =
  '[support thread open] The customer also has a live conversation with the support team in a separate tab. ' +
  'Keep helping with whatever they ask here, but defer to the team on the issue they raised there: do not promise ' +
  'outcomes, refunds, or timelines for it, and do not contradict what a teammate has said.';

export async function registerChatRoute(app: FastifyInstance): Promise<void> {
  app.post('/v1/chat', async (request, reply) => {
    const identity = await verifyHostToken(request.headers.authorization);

    const parsed = chatRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidRequest(reply, parsed.error);

    const { product: productName, sessionId, message, channel, threadId } = parsed.data;
    const product = app.registry.get(productName);
    if (!product) {
      return reply.code(404).send({ error: 'unknown_product', product: productName });
    }

    // The browser supplies the context, but never the identity inside it.
    const context = normalizePageContext(parsed.data.context, productName, identity);

    const session = (sessionId && getSession(sessionId, identity, productName)) || createSession(productName, identity);

    // `team` messages go to the human thread. Without a channel (older SDKs) the
    // whole chat follows the handoff: a teammate owns it until they close it.
    const toTeam = channel === 'team' || (channel === undefined && Boolean(session.handoff?.open));
    if (toTeam) {
      if (!featureEnabled(product, 'escalation')) {
        return reply.code(403).send({ error: 'feature_disabled', feature: 'escalation' });
      }
      session.lastContext = context;
      return sendToTeam(app, request, reply, session, message);
    }

    // Each assistant chat has its own AI conversation and its own view of the page.
    const thread = getThread(session, threadId ?? DEFAULT_THREAD_ID);
    const fingerprint = contextFingerprint(context);
    const isFirstTurn = !thread.lastFingerprint;
    const contextChanged = !isFirstTurn && thread.lastFingerprint !== fingerprint;

    const input: VapiChatMessage[] = [];
    const teamThread = session.handoff?.open ? session.handoff : undefined;
    if (teamThread && thread.teamNoticeFor !== teamThread.conversationId) {
      input.push(buildMessage('system', TEAM_THREAD_NOTICE));
      thread.teamNoticeFor = teamThread.conversationId;
    }
    if (contextChanged) {
      const delta = renderContextDelta(context);
      input.push(buildMessage('system', delta));
      appendTranscript(session, { role: 'system', content: delta });
    }
    input.push(buildMessage('user', message));
    appendTranscript(session, { role: 'user', content: message });

    session.lastContext = context;
    thread.lastFingerprint = fingerprint;
    // Sources belong to the turn that searched; a voice call's searches don't carry over.
    session.pendingSources = undefined;
    touch(session);

    const variableValues = buildVariableValues(context, session.id, identity, 'chat');

    openSseStream(reply);
    const send = (chunk: ChatChunk) => {
      if (reply.raw.writableEnded) return;
      reply.raw.write(`data: ${JSON.stringify(chunk)}\n\n`);
    };
    const heartbeat = setInterval(() => {
      if (!reply.raw.writableEnded) reply.raw.write(': ping\n\n');
    }, HEARTBEAT_MS);

    let answer = '';
    let escalationSent = false;
    const flushPendingEscalation = () => {
      if (escalationSent || !session.pendingEscalationMessage) return;
      escalationSent = true;
      send({ type: 'escalated', sessionId: session.id, data: session.pendingEscalationMessage });
      session.pendingEscalationMessage = undefined;
    };

    try {
      for await (const event of streamChatTurn({
        assistantId: product.assistantId,
        ...(product.squadId ? { squadId: product.squadId } : {}),
        input,
        variableValues,
        ...(thread.previousChatId ? { previousChatId: thread.previousChatId } : {}),
      })) {
        switch (event.type) {
          case 'chat-id':
            linkChatId(session, thread, event.chatId);
            send({ type: 'token', sessionId: session.id, data: '' });
            break;
          case 'delta':
            answer += event.text;
            send({ type: 'token', sessionId: session.id, data: event.text });
            flushPendingEscalation();
            break;
          case 'tool-intent':
            await runMockToolIntent(app, session, event.name, event.args);
            flushPendingEscalation();
            break;
          case 'error':
            send({ type: 'error', sessionId: session.id, data: event.message });
            break;
          case 'done':
            break;
        }
      }

      if (answer.trim()) appendTranscript(session, { role: 'assistant', content: answer.trim() });
      // Set out of band by the search_knowledge tool while the turn streamed.
      const sources = session.pendingSources as KnowledgeSource[] | undefined;
      session.pendingSources = undefined;
      if (answer.trim() && sources?.length && featureEnabled(product, 'sourceReferences')) {
        send({ type: 'sources', sessionId: session.id, data: JSON.stringify(await withFreshImages(sources)) });
      }
      // The teammate can't see the Assistant tab — mirror the exchange into their thread as a note.
      if (teamThread && answer.trim()) {
        const note = `Customer asked the AI assistant (separate tab):\nQ: ${message}\nA: ${answer.trim()}`;
        void addNote(teamThread.conversationId, toIntercomHtml(note)).catch((error: unknown) =>
          request.log.warn({ err: error, sessionId: session.id }, 'mirroring AI exchange to intercom failed'),
        );
      }
      flushPendingEscalation();
      send({ type: 'done', sessionId: session.id });
    } catch (error) {
      request.log.error({ err: error, sessionId: session.id }, 'chat turn failed');
      send({
        type: 'error',
        sessionId: session.id,
        data: 'The assistant is unavailable right now. Please try again.',
      });
    } finally {
      clearInterval(heartbeat);
      if (!reply.raw.writableEnded) reply.raw.end();
    }

    return reply;
  });
}

/**
 * A message for the human team: relayed into the open Intercom thread, or — when
 * none is open — it opens one, with this message as the customer's first line.
 */
async function sendToTeam(
  app: FastifyInstance,
  request: FastifyRequest,
  reply: FastifyReply,
  session: Session,
  message: string,
): Promise<FastifyReply> {
  appendTranscript(session, { role: 'user', content: message });
  openSseStream(reply);
  const write = (chunk: ChatChunk) => {
    if (!reply.raw.writableEnded) reply.raw.write(`data: ${JSON.stringify(chunk)}\n\n`);
  };

  try {
    if (session.handoff?.open) {
      await replyAsUser(session.handoff.conversationId, session.handoff.contactId, toIntercomHtml(message));
      write({ type: 'relayed', sessionId: session.id });
    } else if (session.escalated && !session.handoff) {
      // Escalated through a route with no live thread (log/queue, demo inbox):
      // the message is on the transcript the teammate picks up.
      write({ type: 'relayed', sessionId: session.id });
    } else {
      const outcome = await runEscalateToHuman(app, session, {
        reason: 'Customer opened a chat with the support team',
        summary: message,
      });
      // The SSE frame below tells the widget; nothing is left for a later turn to flush.
      session.pendingEscalationMessage = undefined;
      if (outcome.delivered) write({ type: 'escalated', sessionId: session.id, data: outcome.message });
      else write({ type: 'error', sessionId: session.id, data: outcome.message });
    }
    write({ type: 'done', sessionId: session.id });
  } catch (error) {
    request.log.error({ err: error, sessionId: session.id }, 'message to team failed');
    write({ type: 'error', sessionId: session.id, data: "Your message didn't reach the team. Please try again." });
  } finally {
    if (!reply.raw.writableEnded) reply.raw.end();
  }
  return reply;
}

const SSE_OWNED_HEADERS = new Set(['content-type', 'content-length', 'transfer-encoding', 'connection']);

/**
 * Writing to the raw socket skips Fastify's header pipeline, so headers set by
 * plugins have to be copied across by hand. Missing the CORS header here makes
 * the browser reject an otherwise healthy 200.
 */
function openSseStream(reply: FastifyReply): void {
  const inherited: Record<string, string> = {};
  for (const [key, value] of Object.entries(reply.getHeaders())) {
    if (value === undefined || SSE_OWNED_HEADERS.has(key.toLowerCase())) continue;
    inherited[key] = Array.isArray(value) ? value.join(', ') : String(value);
  }

  reply.raw.writeHead(200, {
    ...inherited,
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
}

/**
 * Only the mock transport surfaces tool intents inline. Against real Vapi the
 * model calls the Gateway's tool endpoints out of band, and the results reach
 * this stream through `session.pendingEscalationMessage`.
 */
async function runMockToolIntent(
  app: FastifyInstance,
  session: Session,
  name: string,
  args: Record<string, unknown>,
): Promise<void> {
  if (name === 'get_context') {
    const result = runGetContext(session);
    app.log.info({ sessionId: session.id, result }, 'get_context (mock transport)');
    return;
  }
  if (name === 'escalate_to_human') {
    if (!featureEnabled(app.registry.get(session.product), 'escalation')) return;
    await runEscalateToHuman(app, session, {
      reason: typeof args.reason === 'string' ? args.reason : 'User asked for a human',
      ...(typeof args.summary === 'string' ? { summary: args.summary } : {}),
    });
    return;
  }
  if (name === 'search_knowledge') {
    app.log.info({ sessionId: session.id, query: args.query }, 'search_knowledge (mock transport)');
    const product = app.registry.get(session.product);
    if (typeof args.query === 'string' && featureEnabled(product, 'sourceReferences')) {
      const corpora = product?.knowledgeCorpora;
      const { chunks } = searchKnowledge(args.query, { topK: 3, ...(corpora?.length ? { corpora } : {}) });
      recordSources(session, chunks);
    }
    return;
  }
  if (name === 'query_rallio_account') {
    if (!featureEnabled(app.registry.get(session.product), 'accountData')) return;
    const result = await runQueryRallioAccount(session);
    app.log.info({ sessionId: session.id, found: result.found }, 'query_rallio_account (mock transport)');
  }
}
