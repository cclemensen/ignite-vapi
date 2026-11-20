import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

// Demo sessions are minted by the Gateway (`GET /api/session`); the signing secret
// stays server-side and is never read by the frontend build.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repoRoot, 'VITE_');

  return {
    plugins: [react()],
    define: {
      __GATEWAY_URL__: JSON.stringify(env.VITE_GATEWAY_URL ?? 'http://localhost:8787'),
      __AGENT_ONLY_DEMO__: JSON.stringify(env.VITE_AGENT_ONLY_DEMO === 'true'),
    },
    server: { port: 5173, strictPort: true },
  };
});
