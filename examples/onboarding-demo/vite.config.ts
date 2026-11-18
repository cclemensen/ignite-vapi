import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { SignJWT } from 'jose';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { buildDemoSessionClaims } from './sessionClaims.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Stands in for the host app's session endpoint. A real host already has one;
 * this exists so the demo can mint a signed session JWT server-side and keep the
 * signing secret out of the browser, exactly like production would.
 */
function devSessionPlugin(secret: string): Plugin {
  return {
    name: 'agentkit-dev-session',
    configureServer(server) {
      server.middlewares.use('/dev/session', (req, res) => {
        void (async () => {
          const url = new URL(req.url ?? '/', 'http://localhost');
          const { userId, role, claims } = buildDemoSessionClaims({
            userId: url.searchParams.get('userId') ?? undefined,
            role: url.searchParams.get('role') ?? undefined,
            name: url.searchParams.get('name') ?? undefined,
            email: url.searchParams.get('email') ?? undefined,
            account_id: url.searchParams.get('account_id') ?? undefined,
            brands: url.searchParams.get('brands') ?? undefined,
            company: url.searchParams.get('company') ?? undefined,
          });

          const token = await new SignJWT(claims)
            .setProtectedHeader({ alg: 'HS256' })
            .setSubject(userId)
            .setIssuedAt()
            .setExpirationTime('1h')
            .sign(new TextEncoder().encode(secret));

          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          res.end(JSON.stringify({ token, user: { id: userId, role } }));
        })();
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repoRoot, '');
  const secret = env.HOST_JWT_SECRET ?? 'dev-only-host-jwt-secret-change-me';

  return {
    plugins: [react(), devSessionPlugin(secret)],
    define: {
      __GATEWAY_URL__: JSON.stringify(env.VITE_GATEWAY_URL ?? 'http://localhost:8787'),
      __AGENT_ONLY_DEMO__: JSON.stringify(env.VITE_AGENT_ONLY_DEMO === 'true'),
    },
    server: { port: 5173, strictPort: true },
  };
});
