import { existsSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { env } from '../env.js';

const gatewayRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const resolveDir = (dir: string | undefined): string | undefined => {
  if (!dir) return undefined;
  const root = isAbsolute(dir) ? dir : resolve(gatewayRoot, dir);
  return existsSync(root) ? root : undefined;
};

const RALLIO_PREFIX = '/rallio/';

/**
 * Serve the built front ends from the Gateway's own origin:
 * - the onboarding POC demo at `/` (DEMO_STATIC_DIR)
 * - the Rallio assistant at `/rallio/` (RALLIO_STATIC_DIR): `embed.js` for host
 *   pages, and a demo page that hosts it
 * One service, one origin, one Intercom webhook.
 */
export async function registerDemoStatic(app: FastifyInstance): Promise<void> {
  const demoRoot = resolveDir(env.DEMO_STATIC_DIR);
  const rallioRoot = resolveDir(env.RALLIO_STATIC_DIR);

  if (rallioRoot) {
    await app.register(fastifyStatic, {
      root: rallioRoot,
      prefix: RALLIO_PREFIX,
      decorateReply: !demoRoot,
      // Host pages load embed.js on every page view; let browsers revalidate rather than refetch.
      setHeaders: (res, path) => {
        if (path.endsWith('embed.js')) res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
      },
    });
    app.get('/rallio', (_request, reply) => reply.redirect(RALLIO_PREFIX));
    app.log.info({ root: rallioRoot }, 'rallio assistant mounted at /rallio/');
  } else {
    app.log.info({ rallioStaticDir: env.RALLIO_STATIC_DIR ?? '(unset)' }, 'rallio assistant not mounted');
  }

  if (demoRoot) {
    await app.register(fastifyStatic, { root: demoRoot, prefix: '/', decorateReply: true });
    app.log.info({ root: demoRoot }, 'demo static UI mounted at /');
  } else {
    app.log.info({ demoStaticDir: env.DEMO_STATIC_DIR ?? '(unset)' }, 'demo static UI not mounted');
  }

  if (!demoRoot && !rallioRoot) return;

  app.setNotFoundHandler(async (request, reply) => {
    const url = request.url;
    if (url.startsWith('/v1/') || url.startsWith('/api/') || url === '/healthz') {
      return reply.code(404).send({ error: 'not_found' });
    }
    if (rallioRoot && url.startsWith(RALLIO_PREFIX)) return reply.sendFile('index.html', rallioRoot);
    if (demoRoot) return reply.sendFile('index.html', demoRoot);
    return reply.code(404).send({ error: 'not_found' });
  });
}
