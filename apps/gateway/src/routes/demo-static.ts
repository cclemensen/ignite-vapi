import { existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { env } from '../env.js';

const gatewayRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const resolveDemoStaticDir = (): string | undefined => {
  if (!env.DEMO_STATIC_DIR) return undefined;
  return isAbsolute(env.DEMO_STATIC_DIR) ? env.DEMO_STATIC_DIR : resolve(gatewayRoot, env.DEMO_STATIC_DIR);
};

/** Serve the built onboarding demo (same origin as the Gateway API). */
export async function registerDemoStatic(app: FastifyInstance): Promise<void> {
  const root = resolveDemoStaticDir();
  if (!root || !existsSync(root)) {
    app.log.info({ demoStaticDir: env.DEMO_STATIC_DIR ?? '(unset)' }, 'demo static UI not mounted');
    return;
  }

  await app.register(fastifyStatic, {
    root,
    prefix: '/',
    decorateReply: true,
  });

  app.setNotFoundHandler(async (request, reply) => {
    if (
      request.url.startsWith('/v1/') ||
      request.url.startsWith('/api/') ||
      request.url === '/healthz'
    ) {
      return reply.code(404).send({ error: 'not_found' });
    }
    return reply.sendFile('index.html', root);
  });

  app.log.info({ root }, 'demo static UI mounted at /');
}
