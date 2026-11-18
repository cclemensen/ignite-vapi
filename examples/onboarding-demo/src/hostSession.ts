import type { SimulatedProfile } from './simulatedProfiles.js';

export interface HostSession {
  token: string;
  user: { id: string; role: string };
}

export interface SessionMintParams {
  userId?: string;
  role?: string;
  name?: string;
  email?: string;
  accountId?: string;
  brands?: string[];
  company?: string;
}

let cached: HostSession | null = null;
let cachedKey = '';
let inFlight: Promise<HostSession> | null = null;
let inFlightKey = '';

function sessionUrl(params?: SessionMintParams): string {
  const path = import.meta.env.PROD ? '/api/session' : '/dev/session';
  if (!params) return path;

  const query = new URLSearchParams();
  if (params.userId) query.set('userId', params.userId);
  if (params.role) query.set('role', params.role);
  if (params.name) query.set('name', params.name);
  if (params.email) query.set('email', params.email);
  if (params.accountId) query.set('account_id', params.accountId);
  if (params.company) query.set('company', params.company);
  if (params.brands?.length) query.set('brands', params.brands.join(','));
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

function cacheKey(params?: SessionMintParams): string {
  return sessionUrl(params);
}

/**
 * Mimics a host app handing its existing session to the SDK. The token is issued
 * by the demo session endpoint, so nothing secret lives in this bundle.
 */
export async function getHostSession(params?: SessionMintParams): Promise<HostSession> {
  const key = cacheKey(params);
  if (cached && cachedKey === key) return cached;
  if (inFlight && inFlightKey === key) return inFlight;

  inFlightKey = key;
  inFlight = fetch(sessionUrl(params))
    .then((response) => {
      if (!response.ok) throw new Error(`session endpoint failed (${response.status})`);
      return response.json() as Promise<HostSession>;
    })
    .then((session) => {
      cached = session;
      cachedKey = key;
      return session;
    })
    .finally(() => {
      inFlight = null;
      inFlightKey = '';
    });
  return inFlight;
}

/** Drop the cached token so the next mint reflects a new simulated profile. */
export function clearHostSession(): void {
  cached = null;
  cachedKey = '';
  inFlight = null;
  inFlightKey = '';
}

export function currentHostToken(): string | null {
  return cached?.token ?? null;
}

export function mintParamsFromProfile(profile: SimulatedProfile): SessionMintParams {
  return {
    userId: `user_${profile.accountId}`,
    role: 'owner',
    name: profile.name,
    email: profile.email,
    accountId: profile.accountId,
    brands: profile.brands,
    company: profile.company,
  };
}
