import { assertDeployableConfig, env } from './env.js';
import { buildServer } from './server.js';

const app = await buildServer();

for (const warning of assertDeployableConfig()) {
  app.log.warn(`config: ${warning}`);
}

try {
  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(
    { products: [...app.registry.keys()], vapi: env.VAPI_MOCK ? 'mock' : 'live', origins: env.ALLOWED_ORIGINS },
    'AgentKit Gateway listening',
  );
} catch (error) {
  app.log.error({ err: error }, 'failed to start');
  process.exit(1);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    app.log.info({ signal }, 'shutting down');
    void app.close().then(() => process.exit(0));
  });
}
