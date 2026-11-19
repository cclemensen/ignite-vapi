import type { FastifyInstance } from 'fastify';
import { SignJWT } from 'jose';
import { z } from 'zod';
import { env } from '../env.js';
import { normalizeBrand } from '../knowledge.js';
import { invalidRequest } from './errors.js';

const demoSessionQuerySchema = z.object({
  userId: z.string().optional(),
  role: z.string().optional(),
  name: z.string().optional(),
  email: z.string().optional(),
  account_id: z.string().optional(),
  brands: z.string().optional(),
  company: z.string().optional(),
});

type DemoSessionQuery = z.infer<typeof demoSessionQuerySchema>;

const trimmed = (value: string | undefined): string | undefined => value?.trim() || undefined;

/** Simulated account ids are forced to `sim_*` so they never match fixture CRM rows. */
function simAccountId(raw: string | undefined): string {
  const value = trimmed(raw);
  if (!value) return 'sim_unknown_0000';
  if (value.startsWith('sim_')) return value;
  return `sim_${value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`;
}

/** Brands from `knowledge/brands.json` only. Content filter claims — never authorization. */
function parseBrands(raw: string | undefined): string[] {
  if (!raw?.trim()) return [];
  const ids = raw.split(',').map((part) => normalizeBrand(part.trim()));
  return [...new Set(ids.filter((id): id is string => Boolean(id)))];
}

function demoClaims(query: DemoSessionQuery): { userId: string; role: string; claims: Record<string, unknown> } {
  const role = trimmed(query.role) ?? 'owner';
  const simulated = Boolean(query.account_id || query.name || query.email || query.brands || query.company);

  if (!simulated) {
    // Walkthrough default — fictional Acme fixture only, not production CRM.
    return {
      userId: trimmed(query.userId) ?? 'user_demo_1',
      role,
      claims: { role, account_id: 'acct_demo_42', email: 'jordan.hale@acme.example.com', name: 'Jordan Hale' },
    };
  }

  const accountId = simAccountId(query.account_id);
  const email = trimmed(query.email);
  const name = trimmed(query.name);
  const company = trimmed(query.company);
  const brands = parseBrands(query.brands);
  return {
    userId: trimmed(query.userId) ?? `user_${accountId}`,
    role,
    claims: {
      role,
      account_id: accountId,
      ...(email ? { email } : {}),
      ...(name ? { name } : {}),
      ...(company ? { company } : {}),
      ...(brands.length > 0 ? { brands } : {}),
    },
  };
}

/**
 * Demo-only stand-in for a host app's session endpoint: mints a signed host JWT
 * server-side so the signing secret never reaches the browser.
 */
export async function registerDemoSessionRoute(app: FastifyInstance): Promise<void> {
  app.get('/api/session', async (request, reply) => {
    if (!env.HOST_JWT_SECRET) {
      return reply.code(503).send({ error: 'HOST_JWT_SECRET is not configured' });
    }
    const query = demoSessionQuerySchema.safeParse(request.query);
    if (!query.success) return invalidRequest(reply, query.error);

    const { userId, role, claims } = demoClaims(query.data);
    const token = await new SignJWT({ ...claims, simulated: true })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(userId)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(new TextEncoder().encode(env.HOST_JWT_SECRET));

    reply.header('Cache-Control', 'no-store');
    return reply.send({ token, user: { id: userId, role, accountId: claims.account_id } });
  });
}
