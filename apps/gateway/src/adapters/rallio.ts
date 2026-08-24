import type { RallioAccountResult } from '@ignite/agent-contract';
import { env } from '../env.js';

const CACHE_TTL_MS = 5 * 60 * 1000;

const cache = new Map<string, { at: number; result: RallioAccountResult }>();

function getCached(clientRef: string): RallioAccountResult | undefined {
  const entry = cache.get(clientRef);
  if (!entry) return undefined;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    cache.delete(clientRef);
    return undefined;
  }
  return entry.result;
}

/**
 * Read-only lookup against Rallio. `clientRef` is the shared key that already
 * links an onboarding account to its Rallio account — resolve it from
 * session identity in tools.ts, don't invent a new mapping here.
 *
 * TODO(confirm): the exact endpoint + response shape below is a placeholder —
 * confirm the real Rallio API path and field names before this goes live.
 * Keep this function GET-only; do not add write calls.
 */
export async function fetchRallioAccount(clientRef: string): Promise<RallioAccountResult> {
  const cached = getCached(clientRef);
  if (cached) return cached;

  const { RALLIO_API_KEY, RALLIO_API_BASE_URL } = env;

  if (!RALLIO_API_KEY || !RALLIO_API_BASE_URL) {
    return { found: false, source: 'rallio', error: 'RALLIO_API_KEY / RALLIO_API_BASE_URL not configured' };
  }

  try {
    const res = await fetch(`${RALLIO_API_BASE_URL.replace(/\/$/, '')}/accounts/${encodeURIComponent(clientRef)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${RALLIO_API_KEY}` },
    });

    if (res.status === 404) {
      const result: RallioAccountResult = { found: false, source: 'rallio', error: 'no matching Rallio account' };
      cache.set(clientRef, { at: Date.now(), result });
      return result;
    }
    if (!res.ok) {
      const result: RallioAccountResult = { found: false, source: 'rallio', error: `Rallio ${res.status}` };
      return result;
    }

    const body = (await res.json()) as Record<string, unknown>;
    const result: RallioAccountResult = {
      found: true,
      source: 'rallio',
      fetchedAt: new Date().toISOString(),
      accountId: clientRef,
      fields: body, // TODO(confirm): map to specific fields once the real shape is known
    };
    cache.set(clientRef, { at: Date.now(), result });
    return result;
  } catch (err) {
    return { found: false, source: 'rallio', error: err instanceof Error ? err.message : 'fetch failed' };
  }
}
