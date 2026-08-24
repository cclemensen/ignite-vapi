import { SignJWT } from 'jose';
import { env, isProduction } from './env.js';

/**
 * Mint a short-lived public-scoped Vapi JWT for browser WebRTC calls.
 * Private key never leaves the Gateway — see Vapi JWT auth docs.
 */
export async function mintPublicVapiToken(assistantId: string): Promise<string> {
  if (!env.VAPI_PRIVATE_KEY) throw new Error('VAPI_PRIVATE_KEY is not configured');
  if (!env.VAPI_ORG_ID) throw new Error('VAPI_ORG_ID is not configured');

  const payload = {
    orgId: env.VAPI_ORG_ID,
    token: {
      tag: 'public',
      restrictions: {
        enabled: isProduction,
        allowedOrigins: env.ALLOWED_ORIGINS,
        allowedAssistantIds: [assistantId],
        allowTransientAssistant: false,
      },
    },
  };

  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('1h')
    .sign(new TextEncoder().encode(env.VAPI_PRIVATE_KEY));
}
