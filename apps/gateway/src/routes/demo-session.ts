import { SignJWT } from 'jose';
import type { FastifyInstance } from 'fastify';
import { env } from '../env.js';

/** Demo host session minting — same contract as the Vite `/dev/session` and Vercel `/api/session`. */
export async function registerDemoSessionRoute(app: FastifyInstance): Promise<void> {
  app.get('/api/session', async (request, reply) => {
    if (!env.HOST_JWT_SECRET) {
      return reply.code(503).send({ error: 'HOST_JWT_SECRET is not configured' });
    }

    const query = request.query as Record<string, string | undefined>;
    const userId = query.userId ?? 'user_demo_1';
    const role = query.role ?? 'owner';

    // Demo persona: a contact at the fictional Acme Home Services client (see fixtures/clients).
    const token = await new SignJWT({
      role,
      account_id: 'acct_demo_42',
      email: 'jordan.hale@acme.example.com',
      name: 'Jordan Hale',
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(env.HOST_JWT_SECRET));

    reply.header('Cache-Control', 'no-store');
    return reply.send({ token, user: { id: userId, role } });
  });
}
