import cors from '@fastify/cors';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import { env } from './env.js';
import { UnauthorizedError } from './identity.js';
import { knowledgeEntryCount, knowledgeStats, loadKnowledge } from './knowledge.js';
import { loadRegistry, type RegisteredProduct } from './registry.js';
import { registerChatRoute } from './routes/chat.js';
import { registerDemoRoutes } from './routes/demo.js';
import { registerDemoSessionRoute } from './routes/demo-session.js';
import { registerDemoStatic } from './routes/demo-static.js';
import { registerIntercomWebhookRoute } from './routes/intercom-webhook.js';
import { registerToolRoutes } from './routes/tools.js';
import { registerVoiceRoute } from './routes/voice.js';
import { registerWebhookRoute } from './routes/webhook.js';
import { registerWidgetRoutes } from './routes/widget.js';
import { sessionCount, sweepExpiredSessions } from './sessions.js';

declare module 'fastify' {
  interface FastifyInstance {
    registry: Map<string, RegisteredProduct>;
  }
}

const SWEEP_INTERVAL_MS = 60_000;

export async function buildServer(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: { level: env.LOG_LEVEL },
    trustProxy: true,
    bodyLimit: 1_000_000,
  });

  app.decorate('registry', await loadRegistry());
  for (const [name, entry] of app.registry) {
    app.log.info({ product: name, chatTarget: entry.squadId ? { squadId: entry.squadId } : { assistantId: entry.assistantId } }, 'vapi chat target');
  }
  const knowledgeReport = await loadKnowledge();
  for (const warning of knowledgeReport.warnings) app.log.warn(`knowledge: ${warning}`);
  app.log.info({ knowledge: knowledgeReport.stats, knowledgeDir: env.KNOWLEDGE_DIR }, 'knowledge corpus loaded');

  await app.register(cors, {
    origin: env.ALLOWED_ORIGINS,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof UnauthorizedError) {
      request.log.warn({ err: error, url: request.url }, 'unauthorized');
      return reply.code(401).send({ error: 'unauthorized', message: error.message });
    }
    const status = error.statusCode ?? 500;
    if (status < 500) {
      // Malformed JSON, wrong content type, oversized body — the caller's mistake, not ours.
      request.log.warn({ err: error, url: request.url }, 'bad request');
      return reply.code(status).send({ error: 'bad_request', message: error.message });
    }
    request.log.error({ err: error, url: request.url }, 'request failed');
    return reply.code(status).send({ error: 'internal_error' });
  });

  app.get('/healthz', async () => ({
    status: 'ok',
    products: [...app.registry.keys()],
    sessions: sessionCount(),
    knowledgeEntries: knowledgeEntryCount(),
    knowledge: knowledgeStats(),
    vapi: env.VAPI_MOCK ? 'mock' : 'live',
    voice: Boolean(env.VAPI_PRIVATE_KEY && (env.VAPI_PUBLIC_KEY || env.VAPI_ORG_ID)),
    intercom: Boolean(env.INTERCOM_ACCESS_TOKEN),
    chatTargets: Object.fromEntries([...app.registry].map(([name, e]) => [name, e.squadId ? `squad:${e.squadId}` : `assistant:${e.assistantId}`])),
    uptime: Math.round(process.uptime()),
  }));

  await registerChatRoute(app);
  await registerVoiceRoute(app);
  await registerToolRoutes(app);
  await registerWidgetRoutes(app);
  await registerWebhookRoute(app);
  await registerIntercomWebhookRoute(app);
  await registerDemoRoutes(app);
  await registerDemoSessionRoute(app);
  await registerDemoStatic(app);

  const sweeper = setInterval(() => {
    const removed = sweepExpiredSessions();
    if (removed > 0) app.log.debug({ removed }, 'swept expired sessions');
  }, SWEEP_INTERVAL_MS);
  sweeper.unref();
  app.addHook('onClose', async () => clearInterval(sweeper));

  return app;
}
