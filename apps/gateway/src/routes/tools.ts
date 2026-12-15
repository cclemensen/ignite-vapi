import {
  SESSION_VARIABLE_KEY,
  escalateToHumanArgsSchema,
  getClientPerformanceArgsSchema,
  getContextArgsSchema,
  getSupportHistoryArgsSchema,
  searchKnowledgeArgsSchema,
} from '@ignite/agent-contract';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { getPerformance } from '../adapters/clientData.js';
import { canRetrieveOperational, isOnboardingAssistant } from '../env.js';
import { verifyToolSecret } from '../identity.js';
import { customerCoverage } from '../coverage.js';
import { hostBrandValues, resolveKnowledgeBrands, searchKnowledge } from '../knowledge.js';
import { featureEnabled, toolAllowed, type RegisteredProduct } from '../registry.js';
import { findSessionByCallId, findSessionByChatId, getSessionById, recordSources, type Session } from '../sessions.js';
import { supportHistoryFor } from '../support.js';
import { runEscalateToHuman, runGetContext, runQueryRallioAccount } from '../tools.js';

/**
 * Vapi wraps server-tool calls in a `message` envelope. A plain `{ arguments }`
 * body is also accepted so the endpoints can be exercised with curl.
 */
interface VapiToolEnvelope {
  message?: {
    type?: string;
    toolCallList?: Array<{ id?: string; name?: string; arguments?: unknown; function?: { name?: string; arguments?: unknown } }>;
    assistant?: { id?: string; name?: string };
    chat?: { id?: string; sessionId?: string; previousChatId?: string; assistantId?: string; assistantOverrides?: { variableValues?: Record<string, unknown> } };
    call?: { id?: string; assistantId?: string; assistantOverrides?: { variableValues?: Record<string, unknown> } };
  };
  sessionId?: string;
  arguments?: Record<string, unknown>;
}

/** Calling assistant id from the Vapi envelope — used for knowledge access control. */
function callingAssistantId(body: VapiToolEnvelope): string | undefined {
  const candidates = [
    body.message?.assistant?.id,
    body.message?.call?.assistantId,
    body.message?.chat?.assistantId,
  ];
  for (const value of candidates) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return undefined;
}

/**
 * Vapi fills `x-vapi-secret` from the assistant's server credential, which can
 * override a custom header of the same name — so a dedicated `x-relay-secret`
 * header (set on the tool) wins when present.
 */
const presentedToolSecret = (request: FastifyRequest): string | undefined =>
  (request.headers['x-relay-secret'] as string | undefined) ?? (request.headers['x-vapi-secret'] as string | undefined);

interface ParsedToolCall {
  toolCallId: string;
  name?: string;
  args: Record<string, unknown>;
}

const asRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
};

function parseToolCalls(body: VapiToolEnvelope): ParsedToolCall[] {
  const list = body.message?.toolCallList ?? [];
  if (list.length === 0) {
    return [{ toolCallId: 'direct', args: asRecord(body.arguments) }];
  }
  return list.map((call, index) => ({
    toolCallId: call.id ?? `call_${index}`,
    ...(call.function?.name ?? call.name ? { name: call.function?.name ?? call.name } : {}),
    args: asRecord(call.function?.arguments ?? call.arguments),
  }));
}

/**
 * Resolves the AgentKit session behind a tool call.
 *
 * Voice (`message.call`): only the call-id index, which the Gateway fills itself
 * (voice proxy) or from an ownership-checked `/v1/voice/link`. Call
 * `variableValues` are never trusted — a browser holding a Vapi public token
 * can create a call with any overrides it likes.
 *
 * Chat (`message.chat`): chats are created only by the Gateway with the private
 * key, so the session id in `variableValues` is trustworthy; the chat-id index
 * is the fallback.
 */
function resolveSession(body: VapiToolEnvelope): Session | undefined {
  if (body.message?.call) {
    const callId = body.message.call.id;
    return callId ? findSessionByCallId(callId) : undefined;
  }

  const variableValues = body.message?.chat?.assistantOverrides?.variableValues;
  const fromVariables = variableValues?.[SESSION_VARIABLE_KEY];
  if (typeof fromVariables === 'string') {
    const session = getSessionById(fromVariables);
    if (session) return session;
  }

  for (const chatId of [body.message?.chat?.id, body.message?.chat?.previousChatId]) {
    if (!chatId) continue;
    const session = findSessionByChatId(chatId);
    if (session) return session;
  }

  // Direct `{ sessionId, arguments }` calls (curl, smoke tests) — never mixed with a Vapi envelope.
  if (!body.message && typeof body.sessionId === 'string') return getSessionById(body.sessionId);
  return undefined;
}

/** Per-call error for tools that cannot run without a verified session. */
const noSessionReply = (reply: FastifyReply, body: VapiToolEnvelope) =>
  reply.code(404).send({
    results: parseToolCalls(body).map((call) => ({
      toolCallId: call.toolCallId,
      error: 'No active AgentKit session for this chat.',
    })),
  });

/** The product a tool call belongs to: its session's, else the registry entry whose assistant is calling. */
function resolveProduct(app: FastifyInstance, body: VapiToolEnvelope, session: Session | undefined): RegisteredProduct | undefined {
  if (session) return app.registry.get(session.product);
  const assistantId = callingAssistantId(body);
  if (!assistantId) return undefined;
  return [...app.registry.values()].find((entry) => entry.assistantId === assistantId);
}

export async function registerToolRoutes(app: FastifyInstance): Promise<void> {
  /**
   * Product-level tool allowlist. A tool the product's registry entry does not
   * list, or whose feature flag is off, is refused here — whatever the Vapi
   * assistant has attached. Calls with no session and no known assistant fall
   * through; every tool that reads customer data already requires a session.
   */
  app.addHook('preHandler', async (request, reply) => {
    const path = request.url.split('?')[0] ?? '';
    if (request.method !== 'POST' || !path.startsWith('/v1/tools/')) return;
    verifyToolSecret(presentedToolSecret(request));
    const tool = path.slice('/v1/tools/'.length);
    const body = (request.body ?? {}) as VapiToolEnvelope;
    const session = resolveSession(body);
    const product = resolveProduct(app, body, session);
    if (!product || toolAllowed(product, tool)) return;
    request.log.warn({ tool, product: product.product, sessionId: session?.id }, 'tool refused: not enabled for this product');
    return reply.send({
      results: parseToolCalls(body).map((call) => ({
        toolCallId: call.toolCallId,
        error: 'This capability is not available for this assistant.',
      })),
    });
  });

  app.post('/v1/tools/get_context', async (request, reply) => {
    verifyToolSecret(presentedToolSecret(request));

    const body = request.body as VapiToolEnvelope;
    const session = resolveSession(body);
    if (!session) return noSessionReply(reply, body);

    const results = parseToolCalls(body).map((call) => {
      const args = getContextArgsSchema.safeParse(call.args);
      const data = runGetContext(session, args.success ? args.data.fields : undefined);
      request.log.info({ sessionId: session.id, userId: session.identity.userId }, 'get_context');
      return { toolCallId: call.toolCallId, result: JSON.stringify(data) };
    });

    return reply.send({ results });
  });

  const escalateHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    verifyToolSecret(presentedToolSecret(request));

    const body = request.body as VapiToolEnvelope;
    const session = resolveSession(body);
    if (!session) return noSessionReply(reply, body);

    const results: Array<{ toolCallId: string; result: string }> = [];
    for (const call of parseToolCalls(body)) {
      const args = escalateToHumanArgsSchema.safeParse(call.args);
      const escalation = await runEscalateToHuman(app, session, {
        reason: args.success ? args.data.reason : 'Unspecified — the agent requested a human',
        ...(args.success && args.data.summary ? { summary: args.data.summary } : {}),
      });
      results.push({ toolCallId: call.toolCallId, result: escalation.message });
    }

    return reply.send({ results });
  };

  app.post('/v1/tools/escalate_human', escalateHandler);
  // Alias so the registered Vapi tool name and the URL can match.
  app.post('/v1/tools/escalate_to_human', escalateHandler);
  // Name used by the Rallio assistants' handoff tool.
  app.post('/v1/tools/handoff_to_human', escalateHandler);

  app.post('/v1/tools/get_client_performance', async (request, reply) => {
    verifyToolSecret(presentedToolSecret(request));

    const body = request.body as VapiToolEnvelope;
    const session = resolveSession(body);
    const results = parseToolCalls(body).map((call) => {
      if (!session) {
        return { toolCallId: call.toolCallId, result: JSON.stringify({ found: false, error: 'Performance data is not available for this conversation.' }) };
      }
      const args = getClientPerformanceArgsSchema.safeParse(call.args);
      const { service, weeks } = args.success ? args.data : { service: 'paid_media' as const, weeks: 4 };
      // Account from the verified session only — the model cannot ask about another client.
      const data = getPerformance(session.identity.accountId, service, weeks);
      request.log.info({ sessionId: session.id, accountId: session.identity.accountId, service, weeks, found: data.found }, 'get_client_performance');
      return { toolCallId: call.toolCallId, result: JSON.stringify(data) };
    });

    return reply.send({ results });
  });

  app.post('/v1/tools/search_knowledge', async (request, reply) => {
    verifyToolSecret(presentedToolSecret(request));

    const body = request.body as VapiToolEnvelope;
    // Optional: knowledge search works without a session, but then only the
    // tool argument or query text can supply a brand.
    const session = resolveSession(body);
    const results = parseToolCalls(body).map((call) => {
      const args = searchKnowledgeArgsSchema.safeParse(call.args);
      const query = args.success ? args.data.query : typeof call.args.query === 'string' ? call.args.query : '';
      if (!query) {
        return { toolCallId: call.toolCallId, error: 'Missing required argument: query' };
      }

      const assistantId = callingAssistantId(body);
      const { brands, source } = resolveKnowledgeBrands({
        verified: session?.identity.brands,
        host: hostBrandValues(session?.lastContext?.state),
        argument: args.success ? args.data.brand : undefined,
        query,
      });

      // Domain: support by default. Onboarding Specialist assistants default to
      // onboarding; any caller may still pass domain explicitly.
      const requestedDomain = args.success ? args.data.domain : undefined;
      const domain = requestedDomain ?? (isOnboardingAssistant(assistantId) ? 'onboarding' : 'support');

      // Operational knowledge requires an allowlisted assistant — the tool
      // argument alone never grants access.
      const requestedType = args.success ? args.data.knowledge_type : undefined;
      const operationalDenied = requestedType === 'operational' && !canRetrieveOperational(assistantId);
      if (operationalDenied) {
        request.log.warn({ assistantId, query }, 'search_knowledge operational access denied');
        return {
          toolCallId: call.toolCallId,
          result: JSON.stringify({
            chunks: [],
            brandContext: { brands, source },
            operationalAccessDenied: true,
          }),
        };
      }

      const product = resolveProduct(app, body, session);
      const corpora = product?.knowledgeCorpora;
      const found = searchKnowledge(query, {
        brands,
        brandSource: source,
        domain,
        ...(corpora && corpora.length > 0 ? { corpora } : {}),
        ...(args.success && args.data.topK ? { topK: args.data.topK } : {}),
        ...(requestedType ? { knowledgeType: requestedType } : {}),
      });
      if (session && featureEnabled(product, 'sourceReferences')) recordSources(session, found.chunks);
      // Help Desk answers depend on the customer's agreement — say what we know about it.
      const helpDeskAnswer = found.chunks.some((c) => c.brands?.includes('ignite-visibility'));
      // Screenshots are shown by the widget; their links are noise to the model.
      const forModel = { ...found, chunks: found.chunks.map(({ images: _images, ...chunk }) => chunk) };
      const data = helpDeskAnswer ? { ...forModel, customerCoverage: customerCoverage(session) } : forModel;
      request.log.info(
        {
          sessionId: session?.id,
          assistantId,
          query,
          domain,
          knowledgeType: requestedType ?? 'customer',
          matches: data.chunks.length,
          brands,
          brandSource: source,
          brandClarificationRequired: data.brandClarificationRequired ?? false,
        },
        'search_knowledge',
      );
      return { toolCallId: call.toolCallId, result: JSON.stringify(data) };
    });

    return reply.send({ results });
  });

  app.post('/v1/tools/get_support_history', async (request, reply) => {
    verifyToolSecret(presentedToolSecret(request));

    const body = request.body as VapiToolEnvelope;
    const session = resolveSession(body);
    if (!session) return noSessionReply(reply, body);

    const results = await Promise.all(
      parseToolCalls(body).map(async (call) => {
        const args = getSupportHistoryArgsSchema.safeParse(call.args);
        try {
          // Customer from the verified session only — the model cannot ask about someone else.
          const data = await supportHistoryFor(session.identity, {
            limit: args.success && args.data.limit ? args.data.limit : 3,
            ...(session.handoff?.conversationId ? { currentConversationId: session.handoff.conversationId } : {}),
          });
          request.log.info(
            { sessionId: session.id, userId: session.identity.userId, conversations: data.conversations.length },
            'get_support_history',
          );
          return { toolCallId: call.toolCallId, result: JSON.stringify(data) };
        } catch (error) {
          request.log.error({ err: error, sessionId: session.id }, 'get_support_history failed');
          return {
            toolCallId: call.toolCallId,
            result: JSON.stringify({ found: false, source: 'intercom', conversations: [], error: 'Support history is unavailable right now.' }),
          };
        }
      }),
    );

    return reply.send({ results });
  });

  app.post('/v1/tools/query_rallio_account', async (request, reply) => {
    verifyToolSecret(presentedToolSecret(request));

    const body = request.body as VapiToolEnvelope;
    const session = resolveSession(body);
    if (!session) return noSessionReply(reply, body);

    const results = await Promise.all(
      parseToolCalls(body).map(async (call) => {
        const data = await runQueryRallioAccount(session);
        request.log.info(
          { sessionId: session.id, userId: session.identity.userId, found: data.found },
          'query_rallio_account',
        );
        return { toolCallId: call.toolCallId, result: JSON.stringify(data) };
      }),
    );

    return reply.send({ results });
  });
}

// LATER (actions): client-side UI tools never reach the Gateway — Vapi emits
// `tool-calls` events to the browser instead. This file stays server-tools only.
