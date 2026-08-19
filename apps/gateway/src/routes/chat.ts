import {
  SESSION_VARIABLE_KEY,
  chatRequestSchema,
  contextFingerprint,
  flattenContextToVariables,
  nestContextVariables,
  renderContextDelta,
  type ChatChunk,
  type PageContext,
} from '@ignite/agent-contract';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { UnauthorizedError, verifyHostToken } from '../identity.js';
import { runGetContext, runEscalateToHuman } from '../tools.js';
import {
  appendTranscript,
  createSession,
  getSession,
  linkChatId,
  touch,
  type Session,
} from '../sessions.js';
import { buildMessage, streamChatTurn, type VapiChatMessage } from '../vapi.js';

const HEARTBEAT_MS = 15_000;

export async function registerChatRoute(app: FastifyInstance): Promise<void> {
  app.post('/v1/chat', async (request, reply) => {
    const identity = await verifyHostToken(request.headers.authorization);

    const parsed = chatRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'invalid_request',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }

    const { product: productName, sessionId, message } = parsed.data;
    const product = app.registry.get(productName);
    if (!product) {
      return reply.code(404).send({ error: 'unknown_product', product: productName });
    }

    // The browser supplies the context, but never the identity inside it.
    const context: PageContext = {
      ...parsed.data.context,
      product: productName,
      user: {
        ...parsed.data.context.user,
        id: identity.userId,
        ...(identity.role ? { role: identity.role } : {}),
      },
    };

    const session = (sessionId && getSession(sessionId, identity, productName)) || createSession(productName, identity);

    const fingerprint = contextFingerprint(context);
    const isFirstTurn = !session.lastFingerprint;
    const contextChanged = !isFirstTurn && session.lastFingerprint !== fingerprint;

    const input: VapiChatMessage[] = [];
    if (contextChanged) {
      const delta = renderContextDelta(context);
      input.push(buildMessage('system', delta));
      appendTranscript(session, { role: 'system', content: delta });
    }
    input.push(buildMessage('user', message));
    appendTranscript(session, { role: 'user', content: message });

    session.lastContext = context;
    session.lastFingerprint = fingerprint;
    touch(session);

    const variableValues: Record<string, unknown> = {
      ...flattenContextToVariables(context),
      ...nestContextVariables(context),
      [SESSION_VARIABLE_KEY]: session.id,
      // Single branch point the shared prompt keys off; voice flips this later.
      transport: { conversationType: 'chat' },
    };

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
        input,
        variableValues,
        ...(session.previousChatId ? { previousChatId: session.previousChatId } : {}),
      })) {
        switch (event.type) {
          case 'chat-id':
            linkChatId(session, event.chatId);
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
    await runEscalateToHuman(app, session, {
      reason: typeof args.reason === 'string' ? args.reason : 'User asked for a human',
      ...(typeof args.summary === 'string' ? { summary: args.summary } : {}),
    });
    return;
  }
  if (name === 'search_knowledge') {
    app.log.info({ sessionId: session.id, query: args.query }, 'search_knowledge (mock transport)');
  }
}

export { UnauthorizedError };
