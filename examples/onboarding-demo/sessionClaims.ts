/**
 * Shared claim builder for demo host JWT minting (`/dev/session`, `/api/session`).
 * Simulated account ids are forced to `sim_*` so they never match fixture CRM rows.
 */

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

export interface DemoSessionQuery {
  userId?: string;
  role?: string;
  name?: string;
  email?: string;
  account_id?: string;
  brands?: string;
  company?: string;
}

export interface DemoSessionClaims {
  userId: string;
  role: string;
  claims: {
    role: string;
    account_id?: string;
    email?: string;
    name?: string;
    company?: string;
    brands?: string[];
    simulated: true;
  };
}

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

/** Build JWT subject + claims from query/body params for the demo session mint. */
export function buildDemoSessionClaims(query: DemoSessionQuery): DemoSessionClaims {
  const simulated = Boolean(
    query.account_id || query.name || query.email || query.brands || query.company,
  );

  if (!simulated) {
    // Walkthrough / legacy default — still fictional Acme fixture, not production CRM.
    return {
      userId: query.userId?.trim() || 'user_demo_1',
      role: query.role?.trim() || 'owner',
      claims: {
        role: query.role?.trim() || 'owner',
        account_id: 'acct_demo_42',
        email: 'jordan.hale@acme.example.com',
        name: 'Jordan Hale',
        simulated: true,
      },
    };
  }

  const accountId = ensureSimAccountId(query.account_id) ?? 'sim_unknown_0000';
  const userId = query.userId?.trim() || `user_${accountId}`;
  const role = query.role?.trim() || 'owner';
  const brands = parseBrands(query.brands);

  return {
    userId,
    role,
    claims: {
      role,
      account_id: accountId,
      email: query.email?.trim() || undefined,
      name: query.name?.trim() || undefined,
      company: query.company?.trim() || undefined,
      ...(brands.length > 0 ? { brands } : {}),
      simulated: true,
    },
  };
}
