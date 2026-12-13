import {
  DEFAULT_THREAD_ID,
  SESSION_VARIABLE_KEY,
  contextFingerprint,
  voiceLinkCallSchema,
  voiceSessionRequestSchema,
} from '@ignite/agent-contract';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { buildVariableValues, normalizePageContext } from '../context-boot.js';
import { env } from '../env.js';
import { featureEnabled } from '../registry.js';
import { verifyHostToken } from '../identity.js';
import { createSession, getOwnedSession, getSession, getThread, linkCallId, touch, type VoiceBoot } from '../sessions.js';
import { mintPublicVapiToken } from '../vapi-token.js';
import { invalidRequest } from './errors.js';

function voiceProxyBase(request: FastifyRequest): string {
  const protoHeader = request.headers['x-forwarded-proto'];
  const proto = (Array.isArray(protoHeader) ? protoHeader[0] : protoHeader) ?? 'http';
  const host = request.headers.host ?? `localhost:${env.PORT}`;
  return `${proto}://${host}/v1/voice/proxy`;
}

/**
 * The body we send to Vapi is built entirely from the session's server-side boot:
 * the browser cannot pick the assistant/squad, define a transient assistant, or
 * write `variableValues` (which carry the session id tools trust).
 */
function webCallBody(boot: VoiceBoot, requested: unknown): Record<string, unknown> {
  const roomDelete = (requested as { roomDeleteOnUserLeaveEnabled?: unknown } | null)?.roomDeleteOnUserLeaveEnabled;
  return {
    ...(boot.squadId ? { squadId: boot.squadId } : { assistantId: boot.assistantId }),
    assistantOverrides: { variableValues: boot.variableValues },
    ...(typeof roomDelete === 'boolean' ? { roomDeleteOnUserLeaveEnabled: roomDelete } : {}),
  };
}

/** The session id the SDK echoes back inside `assistantOverrides.variableValues`. */
function requestedSessionId(body: unknown): string | undefined {
  const value = (body as { assistantOverrides?: { variableValues?: Record<string, unknown> } } | null)?.assistantOverrides
    ?.variableValues?.[SESSION_VARIABLE_KEY];
  return typeof value === 'string' && value ? value : undefined;
}

async function forwardWebCall(body: Record<string, unknown>): Promise<{ status: number; payload: string }> {
  if (!env.VAPI_PUBLIC_KEY) {
    return {
      status: 503,
      payload: JSON.stringify({
        error: 'voice_unavailable',
        message:
          'VAPI_PUBLIC_KEY is not set. Create a Public API Key at dashboard.vapi.ai/org/api-keys (allow http://localhost:5173) and add it to .env.',
      }),
    };
  }

  const response = await fetch(`${env.VAPI_API_BASE_URL}/call/web`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.VAPI_PUBLIC_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  return { status: response.status, payload: await response.text() };
}

export async function registerVoiceRoute(app: FastifyInstance): Promise<void> {
  app.post('/v1/voice/session', async (request, reply) => {
    const identity = await verifyHostToken(request.headers.authorization);

    const parsed = voiceSessionRequestSchema.safeParse(request.body);
    if (!parsed.success) return invalidRequest(reply, parsed.error);

    const { product: productName, sessionId } = parsed.data;
    const product = app.registry.get(productName);
    if (!product) {
      return reply.code(404).send({ error: 'unknown_product', product: productName });
    }
    if (!featureEnabled(product, 'voice')) {
      return reply.code(403).send({ error: 'feature_disabled', feature: 'voice' });
    }

    if (!env.VAPI_PRIVATE_KEY) {
      return reply.code(503).send({
        error: 'voice_unavailable',
        message: 'Voice requires VAPI_PRIVATE_KEY on the Gateway',
      });
    }

    const context = normalizePageContext(parsed.data.context, productName, identity);
    const session =
      (sessionId && getSession(sessionId, identity, productName)) || createSession(productName, identity);

    session.lastContext = context;
    // Voice speaks for the default chat: its next typed turn shouldn't re-announce this page.
    getThread(session, DEFAULT_THREAD_ID).lastFingerprint = contextFingerprint(context);
    touch(session);

    const variableValues = buildVariableValues(context, session.id, identity, 'voice');
    session.voiceBoot = {
      assistantId: product.assistantId,
      ...(product.squadId ? { squadId: product.squadId } : {}),
      variableValues,
    };
    request.log.info(
      {
        sessionId: session.id,
        product: productName,
        page: context.page.route,
        pageContentChars: context.pageContent?.length ?? 0,
        ...(product.squadId ? { squadId: product.squadId } : { assistantId: product.assistantId }),
      },
      'voice session',
    );
    const base = {
      sessionId: session.id,
      assistantId: product.assistantId,
      ...(product.squadId ? { squadId: product.squadId } : {}),
      variableValues,
    };

    // Preferred: Gateway proxy keeps the Vapi public key server-side; browser authenticates with host JWT.
    if (env.VAPI_PUBLIC_KEY) {
      return reply.send({ ...base, vapiProxyUrl: voiceProxyBase(request) });
    }

    // Fallback: mint a public-scoped JWT (requires a separate JWT signing key enabled in Vapi).
    if (!env.VAPI_ORG_ID) {
      return reply.code(503).send({
        error: 'voice_unavailable',
        message: 'Set VAPI_PUBLIC_KEY (recommended) or VAPI_ORG_ID for JWT voice boot',
      });
    }

    let token: string;
    try {
      token = await mintPublicVapiToken(product.assistantId);
    } catch (error) {
      request.log.error({ err: error }, 'voice token mint failed');
      return reply.code(503).send({ error: 'voice_unavailable', message: (error as Error).message });
    }

    request.log.info({ sessionId: session.id, product: productName, mode: 'jwt' }, 'voice session');
    return reply.send({ ...base, token });
  });

  /**
   * Vapi Web SDK proxy — verifies the host JWT, then creates the call that
   * `/v1/voice/session` prepared for the caller's own session, with the org
   * public key. The browser's body only identifies the session; it never shapes
   * the call. See https://docs.vapi.ai/security-and-privacy/proxy-server
   */
  app.post('/v1/voice/proxy/call/web', async (request, reply) => {
    const identity = await verifyHostToken(request.headers.authorization);

    const sessionId = requestedSessionId(request.body);
    const session = sessionId ? getOwnedSession(sessionId, identity) : undefined;
    if (!session) {
      return reply.code(403).send({ error: 'voice_session_required', message: 'Start voice through /v1/voice/session first.' });
    }
    const boot = session.voiceBoot;
    if (!boot) {
      return reply.code(409).send({ error: 'voice_session_used', message: 'This voice session already started a call. Boot a new one.' });
    }
    // Single use: one boot, one call.
    session.voiceBoot = undefined;

    const { status, payload } = await forwardWebCall(webCallBody(boot, request.body));
    if (status >= 400) {
      request.log.warn({ status, sessionId: session.id, payload: payload.slice(0, 500) }, 'voice proxy call/web failed');
      return reply.code(status).type('application/json').send(payload);
    }

    try {
      const parsed = JSON.parse(payload) as { id?: string; webCallUrl?: string; assistant?: { voice?: { provider?: string } } };
      // Link server-side so mid-call tools resolve before the browser reports in.
      if (parsed.id) linkCallId(session, parsed.id);
      request.log.info(
        { sessionId: session.id, callId: parsed.id, hasWebCallUrl: Boolean(parsed.webCallUrl), voiceProvider: parsed.assistant?.voice?.provider },
        'voice proxy call/web ok',
      );
    } catch {
      request.log.info({ status, sessionId: session.id }, 'voice proxy call/web ok');
    }
    return reply.code(status).type('application/json').send(payload);
  });

  /** SDK calls this after Vapi `call-start-success` so mid-call tools can resolve by call id. */
  app.post('/v1/voice/link', async (request, reply) => {
    const identity = await verifyHostToken(request.headers.authorization);

    const parsed = voiceLinkCallSchema.safeParse(request.body);
    if (!parsed.success) return invalidRequest(reply, parsed.error);

    const session = getSession(parsed.data.sessionId, identity, parsed.data.product);
    if (!session) {
      return reply.code(404).send({ error: 'session_not_found' });
    }

    linkCallId(session, parsed.data.callId);
    request.log.info({ sessionId: session.id, callId: parsed.data.callId }, 'voice call linked');

    return reply.send({ ok: true });
  });
}
