import type { FastifyInstance } from 'fastify';
import { SignJWT } from 'jose';
import { z } from 'zod';
import { demoSessionsEnabled, env } from '../env.js';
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

/**
 * Simulated ids are forced to `sim_*` so they never match a real user (Intercom
 * `external_id`, session ownership) or a fixture CRM row.
 */
function simId(raw: string | undefined, fallback: string): string {
  const value = trimmed(raw);
  if (!value) return fallback;
  if (value.startsWith('sim_')) return value.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 52);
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
      userId: simId(query.userId, 'sim_user_demo_1'),
      role,
      claims: { role, account_id: 'acct_demo_42', email: 'jordan.hale@acme.example.com', name: 'Jordan Hale' },
    };
  }

  const accountId = simId(query.account_id, 'sim_unknown_0000');
  const email = trimmed(query.email);
  const name = trimmed(query.name);
  const company = trimmed(query.company);
  const brands = parseBrands(query.brands);
  return {
    userId: simId(query.userId, `sim_user_${accountId.slice(4)}`),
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
 * server-side so the signing secret never reaches the browser. Unauthenticated by
 * design, so it is off unless DEMO_SESSION_ENABLED (default: dev/test only), and
 * what it mints is a `simulated`, `sim_*`-only identity.
 */
export async function registerDemoSessionRoute(app: FastifyInstance): Promise<void> {
  app.get('/api/session', async (request, reply) => {
    if (!demoSessionsEnabled()) return reply.code(404).send({ error: 'not_found' });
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
