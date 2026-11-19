import { gatewayUrl } from './gatewayUrl.js';
import type { SimulatedProfile } from './simulatedProfiles.js';

export interface HostSession {
  token: string;
  /** `accountId` is the Gateway-normalized (`sim_*`) id for simulated profiles. */
  user: { id: string; role: string; accountId?: string };
}

export interface SessionMintParams {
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
  const path = `${gatewayUrl}/api/session`;
  if (!params) return path;

  const query = new URLSearchParams();
  if (params.name) query.set('name', params.name);
  if (params.email) query.set('email', params.email);
  if (params.accountId) query.set('account_id', params.accountId);
  if (params.company) query.set('company', params.company);
  if (params.brands?.length) query.set('brands', params.brands.join(','));
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Mimics a host app handing its existing session to the SDK. The token is issued
 * by the Gateway's demo session endpoint, so nothing secret lives in this bundle.
 */
export async function getHostSession(params?: SessionMintParams): Promise<HostSession> {
  const key = sessionUrl(params);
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
    name: profile.name,
    email: profile.email,
    accountId: profile.accountId,
    brands: profile.brands,
    company: profile.company,
  };
}
