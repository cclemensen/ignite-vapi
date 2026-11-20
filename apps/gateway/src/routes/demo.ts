import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { listMockEscalations, resolveMockEscalation } from '../demo/mockInbox.js';
import { env } from '../env.js';
import { UnauthorizedError, verifyHostToken } from '../identity.js';
import { getSessionById, pushSupportMessage, touch } from '../sessions.js';

const replyBodySchema = z.object({
  text: z.string().min(1).max(4000),
});

function demoEnabled(): boolean {
  return env.DEMO_MOCK_SUPPORT_ENABLED;
}

export async function registerDemoRoutes(app: FastifyInstance): Promise<void> {
  app.get('/v1/demo/escalations', async (_request, reply) => {
    if (!demoEnabled()) return reply.code(404).send({ error: 'not_found' });
    return { escalations: listMockEscalations() };
  });

  app.post('/v1/demo/escalations/:sessionId/reply', async (request, reply) => {
    if (!demoEnabled()) return reply.code(404).send({ error: 'not_found' });

    const { sessionId } = request.params as { sessionId: string };
    const parsed = replyBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request', message: 'text is required' });
    }

    const session = getSessionById(sessionId);
    if (!session) return reply.code(404).send({ error: 'session_not_found' });

    pushSupportMessage(session, { text: parsed.data.text, kind: 'message' });
    resolveMockEscalation(sessionId);

    return { ok: true };
  });

  // Teammate replies for the widget — from the mock inbox or the Intercom relay.
  app.get('/v1/sessions/:sessionId/support-messages', async (request, reply) => {
    if (!demoEnabled() && !env.INTERCOM_ACCESS_TOKEN) return reply.code(404).send({ error: 'not_found' });

    const identity = await verifyHostToken(request.headers.authorization);
    const { sessionId } = request.params as { sessionId: string };

    const session = getSessionById(sessionId);
    if (!session) return reply.code(404).send({ error: 'not_found' });
    if (session.identity.userId !== identity.userId) {
      throw new UnauthorizedError('Session does not belong to this user');
    }

    const messages = session.pendingSupportMessages ?? [];
    session.pendingSupportMessages = [];
    touch(session);

    return { messages, handoffOpen: Boolean(session.handoff?.open) };
  });
}
