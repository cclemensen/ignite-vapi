import type { FastifyInstance } from 'fastify';
import { verifyWebhookSecret } from '../identity.js';
import { findSessionByCallId, findSessionByChatId } from '../sessions.js';

interface VapiWebhookBody {
  message?: {
    type?: string;
    chat?: { id?: string; sessionId?: string };
    call?: { id?: string };
    artifact?: { messages?: unknown[]; transcript?: string };
    analysis?: { summary?: string; successEvaluation?: string };
    endedReason?: string;
  };
}

/**
 * Analytics and audit surface. Handlers are stubs on purpose — the crawl needs
 * the events landing in logs; boards, evals, and warehouse writes come later.
 */
export async function registerWebhookRoute(app: FastifyInstance): Promise<void> {
  app.post('/v1/vapi/webhook', async (request, reply) => {
    verifyWebhookSecret(request.headers['x-vapi-secret'] as string | undefined);

    const body = request.body as VapiWebhookBody;
    const type = body.message?.type ?? 'unknown';
    const chatId = body.message?.chat?.id;
    const callId = body.message?.call?.id;
    const session =
      (chatId ? findSessionByChatId(chatId) : undefined) ??
      (callId ? findSessionByCallId(callId) : undefined);

    const base = { event: type, chatId, callId, sessionId: session?.id, product: session?.product };

    switch (type) {
      case 'end-of-call-report':
      case 'chat.completed':
        app.log.info({ ...base, analysis: body.message?.analysis }, 'vapi report');
        break;
      case 'transcript':
        app.log.debug({ ...base }, 'vapi transcript chunk');
        break;
      case 'tool-calls':
        app.log.info({ ...base }, 'vapi tool-call notification');
        break;
      default:
        app.log.debug({ ...base }, 'vapi webhook');
    }

    return reply.send({ received: true });
  });
}
