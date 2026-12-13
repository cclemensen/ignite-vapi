import { createHash, timingSafeEqual } from 'node:crypto';
import { decodeProtectedHeader, importSPKI, jwtVerify, type JWTPayload, type KeyLike } from 'jose';
import type { HostIdentity } from '@ignite/agent-contract';
import { demoSessionsEnabled, env } from './env.js';

export class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

let cachedPublicKey: KeyLike | null = null;

/**
 * Picks the key for this token's algorithm. Both may be configured at once: the
 * host app (Rallio) signs RS256 with its private key, while the demo minter signs
 * HS256 with the shared secret — one Gateway can serve both.
 */
async function verificationKey(token: string): Promise<{ key: KeyLike | Uint8Array; algorithms: string[] }> {
  let alg: string | undefined;
  try {
    alg = decodeProtectedHeader(token).alg;
  } catch {
    throw new UnauthorizedError('Invalid host session token: malformed header');
  }
  if (alg === 'RS256' && env.HOST_JWT_PUBLIC_KEY) {
    cachedPublicKey ??= await importSPKI(env.HOST_JWT_PUBLIC_KEY.replace(/\\n/g, '\n'), 'RS256');
    return { key: cachedPublicKey, algorithms: ['RS256'] };
  }
  if (alg === 'HS256' && env.HOST_JWT_SECRET) {
    return { key: new TextEncoder().encode(env.HOST_JWT_SECRET), algorithms: ['HS256'] };
  }
  if (!env.HOST_JWT_PUBLIC_KEY && !env.HOST_JWT_SECRET) {
    throw new UnauthorizedError('Gateway has no host JWT verification key configured');
  }
  throw new UnauthorizedError(`Invalid host session token: ${alg ?? 'unknown'} tokens are not accepted`);
}

const firstString = (payload: JWTPayload, keys: string[]): string | undefined => {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
};

const stringList = (value: unknown): string[] => {
  const items = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  return items.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean);
};

/**
 * The trust boundary: identity always comes from the host app's verified session
 * token. Nothing downstream — prompt, model, or tool argument — can widen it.
 */
export async function verifyHostToken(authorizationHeader: string | undefined): Promise<HostIdentity> {
  const token = authorizationHeader?.replace(/^Bearer\s+/i, '').trim();
  if (!token) throw new UnauthorizedError('Missing host session token');

  const { key, algorithms } = await verificationKey(token);

  let payload: JWTPayload;
  try {
    const verified = await jwtVerify(token, key, {
      algorithms,
      ...(env.HOST_JWT_ISSUER ? { issuer: env.HOST_JWT_ISSUER } : {}),
      ...(env.HOST_JWT_AUDIENCE ? { audience: env.HOST_JWT_AUDIENCE } : {}),
    });
    payload = verified.payload;
  } catch (error) {
    throw new UnauthorizedError(`Invalid host session token: ${(error as Error).message}`);
  }

  const userId = firstString(payload, ['sub', 'user_id', 'userId']);
  if (!userId) throw new UnauthorizedError('Host session token has no subject');

  const identity: HostIdentity = { userId };
  const accountId = firstString(payload, ['account_id', 'accountId', 'org_id']);
  const role = firstString(payload, ['role']);
  const email = firstString(payload, ['email']);
  const name = firstString(payload, ['name', 'full_name']);
  if (accountId) identity.accountId = accountId;
  if (role) identity.role = role;
  if (email) identity.email = email;
  if (name) identity.name = name;
  const brands = stringList(payload['brands'] ?? payload['brand']);
  if (brands.length > 0) identity.brands = brands;

  if (payload['simulated'] === true) {
    // Demo tokens only live as long as the demo minter is enabled, and only for sim_* users.
    if (!demoSessionsEnabled()) throw new UnauthorizedError('Simulated sessions are disabled');
    if (!userId.startsWith('sim_')) throw new UnauthorizedError('Simulated session has a non-simulated subject');
    identity.simulated = true;
  }

  return identity;
}

/** Constant-time comparison for the shared secret Vapi presents on tool calls. */
export function verifyToolSecret(presented: string | undefined): void {
  if (!env.VAPI_TOOL_SECRET) {
    if (env.NODE_ENV === 'production') throw new UnauthorizedError('Tool secret not configured');
    return;
  }
  const expected = createHash('sha256').update(env.VAPI_TOOL_SECRET).digest();
  const actual = createHash('sha256').update(presented ?? '').digest();
  if (!timingSafeEqual(expected, actual)) throw new UnauthorizedError('Invalid tool secret');
}

export function verifyWebhookSecret(presented: string | undefined): void {
  if (!env.VAPI_WEBHOOK_SECRET) {
    if (env.NODE_ENV === 'production') throw new UnauthorizedError('Webhook secret not configured');
    return;
  }
  const expected = createHash('sha256').update(env.VAPI_WEBHOOK_SECRET).digest();
  const actual = createHash('sha256').update(presented ?? '').digest();
  if (!timingSafeEqual(expected, actual)) throw new UnauthorizedError('Invalid webhook secret');
}
