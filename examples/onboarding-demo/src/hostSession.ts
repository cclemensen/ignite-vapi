export interface HostSession {
  token: string;
  user: { id: string; role: string };
}

let cached: HostSession | null = null;
let inFlight: Promise<HostSession> | null = null;

/**
 * Mimics a host app handing its existing session to the SDK. The token is issued
 * by the dev server, so nothing secret lives in this bundle.
 */
export async function getHostSession(): Promise<HostSession> {
  if (cached) return cached;
  inFlight ??= fetch(import.meta.env.PROD ? '/api/session' : '/dev/session')
    .then((response) => {
      if (!response.ok) throw new Error(`dev session endpoint failed (${response.status})`);
      return response.json() as Promise<HostSession>;
    })
    .then((session) => {
      cached = session;
      return session;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export function currentHostToken(): string | null {
  return cached?.token ?? null;
}
