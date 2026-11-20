import type { FastifyInstance } from 'fastify';
import { fromIntercomHtml, verifyWebhookSignature } from '../intercom.js';
import { appendTranscript, findSessionByHandoff, pushSupportMessage, touch } from '../sessions.js';

interface IntercomPart {
  part_type?: string;
  body?: string | null;
  author?: { type?: string; name?: string };
}

interface IntercomNotification {
  type?: string;
  topic?: string;
  data?: {
    item?: {
      type?: string;
      id?: string | number;
      conversation_parts?: { conversation_parts?: IntercomPart[] };
    };
  };
}

/**
 * Intercom → chat. Teammate replies become support messages the widget polls
 * for; closing the conversation hands the chat back to the assistant.
 *
 * Scoped plugin so the JSON parser can keep the raw body for the signature check
 * without changing parsing for any other route.
 */
export async function registerIntercomWebhookRoute(app: FastifyInstance): Promise<void> {
  await app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => done(null, body));

    // Intercom checks the endpoint with a HEAD request when the webhook URL is saved.
    scope.get('/v1/intercom/webhook', async () => ({ ok: true }));

    scope.post('/v1/intercom/webhook', async (request, reply) => {
      const raw = typeof request.body === 'string' ? request.body : '';
      if (!verifyWebhookSignature(raw, request.headers['x-hub-signature'] as string | undefined)) {
        request.log.warn('intercom webhook signature mismatch');
        return reply.code(401).send({ error: 'invalid_signature' });
      }

      let event: IntercomNotification;
      try {
        event = JSON.parse(raw) as IntercomNotification;
      } catch {
        return reply.code(400).send({ error: 'invalid_json' });
      }

      const topic = event.topic ?? '';
      const item = event.data?.item;
      const conversationId = item?.id !== undefined ? String(item.id) : undefined;

      if (topic === 'ping' || !conversationId) return reply.send({ ok: true });

      const session = findSessionByHandoff(conversationId);
      request.log.debug(
        {
          topic,
          conversationId,
          matchedSession: session?.id ?? null,
          parts: (item?.conversation_parts?.conversation_parts ?? []).map((p) => ({ type: p.part_type, author: p.author?.type, hasBody: Boolean(p.body) })),
        },
        'intercom webhook received',
      );
      if (!session?.handoff) {
        // Not one of ours (or the session expired) — Intercom emails the customer as usual.
        request.log.debug({ topic, conversationId }, 'intercom webhook for unknown conversation');
        return reply.send({ ok: true });
      }

      // A teammate's visible reply can arrive as part_type `comment`, or as
      // `assignment` / `open` / `close` when the reply also assigned, reopened or
      // closed the conversation. Internal notes never reach the customer.
      const relayTeammateParts = () => {
        let relayed = 0;
        for (const part of item?.conversation_parts?.conversation_parts ?? []) {
          if (part.author?.type !== 'admin' || part.part_type === 'note' || !part.body) continue;
          const text = fromIntercomHtml(part.body);
          if (!text) continue;
          const author = part.author.name ?? 'Rallio team';
          pushSupportMessage(session, { text, kind: 'message', author });
          appendTranscript(session, { role: 'system', content: `[teammate ${author}] ${text}` });
          relayed += 1;
        }
        return relayed;
      };

      if (topic === 'conversation.admin.replied') {
        const relayed = relayTeammateParts();
        request.log.info({ conversationId, sessionId: session.id, relayed }, 'teammate reply relayed');
      } else if (topic === 'conversation.admin.closed') {
        relayTeammateParts();
        session.handoff.open = false;
        session.escalated = false;
        pushSupportMessage(session, {
          text: "The team has closed this conversation. You're back with the assistant.",
          kind: 'closed',
        });
        appendTranscript(session, { role: 'system', content: '[handoff closed by teammate]' });
        touch(session);
        request.log.info({ conversationId, sessionId: session.id }, 'handoff closed');
      }

      return reply.send({ ok: true });
    });
  });
}
