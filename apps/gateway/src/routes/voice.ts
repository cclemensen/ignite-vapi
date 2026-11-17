import { contextFingerprint, voiceLinkCallSchema, voiceSessionRequestSchema } from '@ignite/agent-contract';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { buildVariableValues, normalizePageContext } from '../context-boot.js';
import { env } from '../env.js';
import { verifyHostToken } from '../identity.js';
import { createSession, getSession, linkCallId, touch } from '../sessions.js';
import { mintPublicVapiToken } from '../vapi-token.js';

function voiceProxyBase(request: FastifyRequest): string {
  const protoHeader = request.headers['x-forwarded-proto'];
  const proto = (Array.isArray(protoHeader) ? protoHeader[0] : protoHeader) ?? 'http';
  const host = request.headers.host ?? `localhost:${env.PORT}`;
  return `${proto}://${host}/v1/voice/proxy`;
}

async function forwardWebCall(body: unknown): Promise<{ status: number; payload: string }> {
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
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'invalid_request',
        issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }

    const { product: productName, sessionId } = parsed.data;
    const product = app.registry.get(productName);
    if (!product) {
      return reply.code(404).send({ error: 'unknown_product', product: productName });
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
    session.lastFingerprint = contextFingerprint(context);
    touch(session);

    const variableValues = buildVariableValues(context, session.id, identity, 'voice');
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
   * Vapi Web SDK proxy — verifies host JWT, forwards call/web with the org public key.
   * See https://docs.vapi.ai/security-and-privacy/proxy-server
   */
  app.post('/v1/voice/proxy/call/web', async (request, reply) => {
    await verifyHostToken(request.headers.authorization);

    const { status, payload } = await forwardWebCall(request.body);
    if (status >= 400) {
      request.log.warn({ status, payload: payload.slice(0, 500) }, 'voice proxy call/web failed');
    } else {
      try {
        const parsed = JSON.parse(payload) as { id?: string; webCallUrl?: string; assistant?: { voice?: unknown } };
        request.log.info(
          {
            callId: parsed.id,
            hasWebCallUrl: Boolean(parsed.webCallUrl),
            voiceProvider: (parsed.assistant as { voice?: { provider?: string } } | undefined)?.voice?.provider,
          },
          'voice proxy call/web ok',
        );
      } catch {
        request.log.info({ status }, 'voice proxy call/web ok');
      }
    }
    return reply.code(status).type('application/json').send(payload);
  });

  /** SDK calls this after Vapi `call-start-success` so mid-call tools can resolve by call id. */
  app.post('/v1/voice/link', async (request, reply) => {
    const identity = await verifyHostToken(request.headers.authorization);

    const parsed = voiceLinkCallSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid_request' });
    }

    const session = getSession(parsed.data.sessionId, identity, parsed.data.product);
    if (!session) {
      return reply.code(404).send({ error: 'session_not_found' });
    }

    linkCallId(session, parsed.data.callId);
    request.log.info({ sessionId: session.id, callId: parsed.data.callId }, 'voice call linked');

    return reply.send({ ok: true });
  });
}
