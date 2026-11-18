import { SignJWT } from 'jose';
import type { FastifyInstance } from 'fastify';
import { env } from '../env.js';

/** Brand ids the demo session mint may put in the JWT. Content filter only — not authorization. */
const ALLOWED_BRANDS = new Set([
  'five-star-rated',
  'best-pick-reports',
  'ignite-visibility',
  'socius',
  'legacy-market-hardware',
  'legacy-jimmy-marketing',
  'legacy-qiigo',
  '33-mile-radius',
]);

function ensureSimAccountId(raw: string | undefined): string | undefined {
  if (!raw?.trim()) return undefined;
  const trimmed = raw.trim();
  if (trimmed.startsWith('sim_')) return trimmed;
  return `sim_${trimmed.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`;
}

function parseBrands(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter((id) => ALLOWED_BRANDS.has(id));
}

/** Demo host session minting — same contract as the Vite `/dev/session` and Vercel `/api/session`. */
export async function registerDemoSessionRoute(app: FastifyInstance): Promise<void> {
  app.get('/api/session', async (request, reply) => {
    if (!env.HOST_JWT_SECRET) {
      return reply.code(503).send({ error: 'HOST_JWT_SECRET is not configured' });
    }

    const query = request.query as Record<string, string | undefined>;
    const simulated = Boolean(query.account_id || query.name || query.email || query.brands || query.company);

    let userId: string;
    let role: string;
    let claims: Record<string, unknown>;

    if (!simulated) {
      // Walkthrough default — fictional Acme fixture only, not production CRM.
      userId = query.userId ?? 'user_demo_1';
      role = query.role ?? 'owner';
      claims = {
        role,
        account_id: 'acct_demo_42',
        email: 'jordan.hale@acme.example.com',
        name: 'Jordan Hale',
        simulated: true,
      };
    } else {
      const accountId = ensureSimAccountId(query.account_id) ?? 'sim_unknown_0000';
      userId = query.userId?.trim() || `user_${accountId}`;
      role = query.role ?? 'owner';
      const brands = parseBrands(query.brands);
      claims = {
        role,
        account_id: accountId,
        ...(query.email?.trim() ? { email: query.email.trim() } : {}),
        ...(query.name?.trim() ? { name: query.name.trim() } : {}),
        ...(query.company?.trim() ? { company: query.company.trim() } : {}),
        ...(brands.length > 0 ? { brands } : {}),
        simulated: true,
      };
    }

    const token = await new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(env.HOST_JWT_SECRET));

    reply.header('Cache-Control', 'no-store');
    return reply.send({ token, user: { id: userId, role } });
  });
}
