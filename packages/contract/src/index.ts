/**
 * AgentKit canonical contract.
 *
 * This is the single definition of `PageContext` and the wire shapes shared by
 * the Gateway and the frontend SDK. Both import it, so the schema cannot drift.
 * Zero runtime dependencies other than zod.
 */
import { z } from 'zod';

/* -------------------------------------------------------------------------- */
/* PageContext                                                                */
/* -------------------------------------------------------------------------- */

export interface PageContext {
  /** 'onboarding' | 'rallio' | 'everconnect' | … */
  product: string;
  /** Platform area, e.g. 'leads' | 'campaigns' | 'reputation' | 'billing'. */
  module?: string;
  page: { route: string; title?: string };
  /** The thing on screen (a lead, a location, a campaign). */
  entity?: { type: string; id: string; label?: string };
  /** Wizards / onboarding flows. */
  flow?: { name: string; step: string; totalSteps?: number };
  /** Derived from the host session, never from what the user claims. */
  user: { id: string; role?: string; locale?: string };
  /** Small, explicitly whitelisted, non-sensitive UI facts. Never secrets. */
  state?: Record<string, unknown>;
  /**
   * Host-supplied description of what the user sees on this screen — headings, copy,
   * checklist text, labels. The host app owns this (from its route/CMS/store), not a
   * separate AgentKit knowledge corpus. Never secrets or PII dumps.
   */
  pageContent?: string;
  /** Allowed actions. Reserved — see LATER (actions). */
  capabilities?: string[];
}

export const pageSchema = z.object({
  route: z.string().min(1),
  title: z.string().optional(),
});

export const entitySchema = z.object({
  type: z.string().min(1),
  id: z.string().min(1),
  label: z.string().optional(),
});

export const flowSchema = z.object({
  name: z.string().min(1),
  step: z.string().min(1),
  totalSteps: z.number().int().positive().optional(),
});

export const userSchema = z.object({
  id: z.string().min(1),
  role: z.string().optional(),
  locale: z.string().optional(),
});

/**
 * `state` is deliberately capped. It is a handful of UI facts, not an app-state
 * dump — anything authoritative or sensitive belongs behind the `get_context`
 * server tool.
 */
export const MAX_STATE_KEYS = 20;
export const MAX_STATE_VALUE_LENGTH = 200;
/** Host page copy the model should treat as "what is on screen". */
export const MAX_PAGE_CONTENT_LENGTH = 16_000;

export const stateSchema = z
  .record(z.unknown())
  .refine((s) => Object.keys(s).length <= MAX_STATE_KEYS, {
    message: `state may hold at most ${MAX_STATE_KEYS} whitelisted keys`,
  });

export const pageContextSchema = z.object({
  product: z.string().min(1),
  module: z.string().optional(),
  page: pageSchema,
  entity: entitySchema.optional(),
  flow: flowSchema.optional(),
  user: userSchema,
  state: stateSchema.optional(),
  pageContent: z.string().max(MAX_PAGE_CONTENT_LENGTH).optional(),
  capabilities: z.array(z.string()).optional(),
}) satisfies z.ZodType<PageContext, z.ZodTypeDef, unknown>;

/* -------------------------------------------------------------------------- */
/* Chat wire shapes                                                           */
/* -------------------------------------------------------------------------- */

export interface ChatRequest {
  product: string;
  /** Omitted on the first turn; the Gateway returns one to continue with. */
  sessionId?: string;
  message: string;
  /** Current context, sent every turn. */
  context: PageContext;
}

export const chatRequestSchema = z.object({
  product: z.string().min(1),
  sessionId: z.string().min(1).optional(),
  message: z.string().min(1).max(4000),
  context: pageContextSchema,
}) satisfies z.ZodType<ChatRequest, z.ZodTypeDef, unknown>;

/** `relayed` = the message went to a human teammate (handoff active), so no assistant reply follows. */
export type ChatChunkType = 'token' | 'done' | 'escalated' | 'relayed' | 'error';

export interface ChatChunk {
  type: ChatChunkType;
  sessionId: string;
  data?: string;
}

export const chatChunkSchema = z.object({
  type: z.enum(['token', 'done', 'escalated', 'relayed', 'error']),
  sessionId: z.string(),
  data: z.string().optional(),
});

/* -------------------------------------------------------------------------- */
/* Voice wire shapes                                                          */
/* -------------------------------------------------------------------------- */

export interface VoiceSessionRequest {
  product: string;
  sessionId?: string;
  context: PageContext;
}

export const voiceSessionRequestSchema = z.object({
  product: z.string().min(1),
  sessionId: z.string().min(1).optional(),
  context: pageContextSchema,
}) satisfies z.ZodType<VoiceSessionRequest, z.ZodTypeDef, unknown>;

/** Public-scoped Vapi JWT + boot payload — private key never leaves the Gateway. */
export interface VoiceSessionResponse {
  sessionId: string;
  /** Used when no squad is configured; Vapi Web SDK starts this assistant. */
  assistantId: string;
  /** When set, web voice uses the same Squad as chat (router + knowledge tools). */
  squadId?: string;
  /** Public JWT or public API key when not using the Gateway voice proxy. */
  token?: string;
  variableValues: Record<string, unknown>;
  /** When set, @vapi-ai/web sends call/web to the Gateway (host JWT); the Gateway calls Vapi with the public key. */
  vapiProxyUrl?: string;
}

export interface VoiceLinkCallRequest {
  product: string;
  sessionId: string;
  callId: string;
}

export const voiceLinkCallSchema = z.object({
  product: z.string().min(1),
  sessionId: z.string().min(1),
  callId: z.string().min(1),
}) satisfies z.ZodType<VoiceLinkCallRequest, z.ZodTypeDef, unknown>;

/* -------------------------------------------------------------------------- */
/* Escalation                                                                 */
/* -------------------------------------------------------------------------- */

export interface EscalationRequest {
  sessionId: string;
  product: string;
  reason: string;
  context: PageContext;
  transcript?: string;
}

export const escalationRequestSchema = z.object({
  sessionId: z.string().min(1),
  product: z.string().min(1),
  reason: z.string().min(1),
  context: pageContextSchema,
  transcript: z.string().optional(),
}) satisfies z.ZodType<EscalationRequest, z.ZodTypeDef, unknown>;

export interface EscalationResult {
  escalationId: string;
  /** Where it was routed — 'queue' or 'ticket' once external routes are wired up. */
  route: string;
  /** Short line the agent can relay to the user verbatim. */
  message: string;
}

/* -------------------------------------------------------------------------- */
/* Platform adapters (harvesting layer)                                       */
/* -------------------------------------------------------------------------- */

export interface PlatformAdapter {
  platform: string;
  fetchClientData(clientRef: string): Promise<{
    fields: Record<string, unknown>;
    fetchedAt: string;
    source: string;
  }>;
}

export interface RallioAccountResult {
  found: boolean;
  source: 'rallio';
  fetchedAt?: string;
  accountId?: string;
  fields?: Record<string, unknown>;
  error?: string;
}

/* -------------------------------------------------------------------------- */
/* Tool schemas (arguments the model may pass)                                */
/* -------------------------------------------------------------------------- */

export const TOOL_GET_CONTEXT = 'get_context';
export const TOOL_ESCALATE_TO_HUMAN = 'escalate_to_human';
export const TOOL_SEARCH_KNOWLEDGE = 'search_knowledge';
export const TOOL_QUERY_RALLIO_ACCOUNT = 'query_rallio_account';

/**
 * `get_context` takes no identifying arguments on purpose: identity comes from
 * the verified host session the Gateway holds for the chat, never from the model.
 */
export const getContextArgsSchema = z.object({
  fields: z.array(z.string()).optional(),
});
export type GetContextArgs = z.infer<typeof getContextArgsSchema>;

export interface GetContextResult {
  plan: string;
  onboardingStep: string;
  accountStatus: string;
  [key: string]: unknown;
}

export const escalateToHumanArgsSchema = z.object({
  reason: z.string().min(1),
  summary: z.string().optional(),
});
export type EscalateToHumanArgs = z.infer<typeof escalateToHumanArgsSchema>;

/** `get_client_performance`: the account comes from the verified session, never from the model. */
export const getClientPerformanceArgsSchema = z.object({
  service: z.enum(['paid_media', 'seo', 'local_seo', 'earned_media']).default('paid_media'),
  weeks: z.coerce.number().int().min(1).max(12).default(4),
});
export type GetClientPerformanceArgs = z.infer<typeof getClientPerformanceArgsSchema>;

export const searchKnowledgeArgsSchema = z.object({
  query: z.string().min(1),
  topK: z.number().int().positive().max(5).optional(),
});
export type SearchKnowledgeArgs = z.infer<typeof searchKnowledgeArgsSchema>;

export interface KnowledgeChunk {
  /** Slug of the heading, e.g. `google-ads-customer-id-cid`. */
  id: string;
  /** The `###` heading text. */
  title: string;
  /** The parent `##` section. */
  category: string;
  /** What / Why / Where / Reference — placeholders already resolved. */
  body: string;
}

export interface SearchKnowledgeResult {
  chunks: KnowledgeChunk[];
}

/** No identifying arguments — identity comes from the verified host session. */
export const queryRallioAccountArgsSchema = z.object({});
export type QueryRallioAccountArgs = z.infer<typeof queryRallioAccountArgsSchema>;

/** JSON-Schema style declarations to register these tools in Vapi. */
export const toolDefinitions = {
  [TOOL_GET_CONTEXT]: {
    name: TOOL_GET_CONTEXT,
    description:
      'Fetch authoritative account data for the current user (plan, account status, onboarding step). Use this instead of guessing account specifics.',
    parameters: {
      type: 'object',
      properties: {
        fields: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional subset of fields to return.',
        },
      },
      required: [],
    },
  },
  [TOOL_ESCALATE_TO_HUMAN]: {
    name: TOOL_ESCALATE_TO_HUMAN,
    description:
      'Hand the conversation to a human teammate. Call this when the user asks for a person, when confidence is low, or on sensitive/billing topics.',
    parameters: {
      type: 'object',
      properties: {
        reason: {
          type: 'string',
          description: 'Why a human is needed, in one sentence.',
        },
        summary: {
          type: 'string',
          description: 'Short summary of the conversation so far for the teammate.',
        },
      },
      required: ['reason'],
    },
  },
  [TOOL_SEARCH_KNOWLEDGE]: {
    name: TOOL_SEARCH_KNOWLEDGE,
    description:
      'Search the markdown knowledge corpus: onboarding data-element how-tos, Acme Home Services client strategy (profile, performance, meetings, recommendations), and Ignite strategic principles. Use specific queries; call more than once when a question spans performance, stakeholders, and recommendations. Returns the most relevant entries.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: "The user's question or the topic to retrieve (e.g. August performance, last QBR decisions, CFO concerns, Phoenix vs Dallas)." },
        topK: { type: 'number', description: 'Max entries to return (default 5).' },
      },
      required: ['query'],
    },
  },
  [TOOL_QUERY_RALLIO_ACCOUNT]: {
    name: TOOL_QUERY_RALLIO_ACCOUNT,
    description:
      "Look up a client's Rallio account/profile data (read-only — cannot change anything in Rallio). Use when the user asks about their Rallio setup, profile status, or connected accounts. Takes no identifying arguments — identity is established by the Gateway.",
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
} as const;

/* -------------------------------------------------------------------------- */
/* Context → prompt plumbing                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Variable key the Gateway uses to correlate a Vapi chat back to an AgentKit
 * session when a server tool fires mid-turn. Set server-side only.
 */
export const SESSION_VARIABLE_KEY = 'agentkit.sessionId';

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const stringifyValue = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.map(stringifyValue).join(', ');
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

/**
 * Flattens a `PageContext` into dot-path string variables for
 * `assistantOverrides.variableValues` — e.g. `flow.step`, `page.title`.
 * Values are truncated so a chatty host app can't bloat the prompt.
 */
export function flattenContextToVariables(ctx: PageContext): Record<string, string> {
  const out: Record<string, string> = {};

  const walk = (value: unknown, path: string): void => {
    if (isPlainObject(value)) {
      for (const [key, child] of Object.entries(value)) {
        walk(child, path ? `${path}.${key}` : key);
      }
      return;
    }
    const flat = stringifyValue(value);
    if (flat === '') return;
    const maxLen = path === 'pageContent' ? MAX_PAGE_CONTENT_LENGTH : MAX_STATE_VALUE_LENGTH;
    out[path] = flat.length > maxLen ? `${flat.slice(0, maxLen)}…` : flat;
  };

  walk(ctx, '');
  return out;
}

/**
 * Nested mirror of the flat variables. Vapi templates resolve with LiquidJS, so
 * `{{ flow.step }}` needs a real `flow` object; the flat keys stay for prompts
 * written against literal `{{page.title}}` placeholders.
 */
export function nestContextVariables(ctx: PageContext): Record<string, unknown> {
  return JSON.parse(JSON.stringify(ctx)) as Record<string, unknown>;
}

/**
 * One-paragraph summary of where the user is, injected as a `system` message
 * when the page or state changes mid-session (the live delta channel).
 */
export function renderContextDelta(ctx: PageContext): string {
  const parts: string[] = [];
  parts.push(`The user has moved. They are now in ${ctx.product}`);
  if (ctx.module) parts.push(`module "${ctx.module}"`);
  parts.push(`on page "${ctx.page.title ?? ctx.page.route}" (${ctx.page.route})`);
  if (ctx.flow) {
    const total = ctx.flow.totalSteps ? ` of ${ctx.flow.totalSteps}` : '';
    parts.push(`in the "${ctx.flow.name}" flow at step "${ctx.flow.step}"${total}`);
  }
  if (ctx.entity) {
    parts.push(`looking at ${ctx.entity.type} ${ctx.entity.label ?? ctx.entity.id}`);
  }
  if (ctx.user.role) parts.push(`Their role is ${ctx.user.role}`);

  const stateEntries = Object.entries(ctx.state ?? {}).filter(([, v]) => v !== undefined && v !== null);
  const stateLine = stateEntries.length
    ? ` Current UI state: ${stateEntries.map(([k, v]) => `${k}=${stringifyValue(v)}`).join(', ')}.`
    : '';
  const contentHint = ctx.pageContent
    ? ' The host supplied full page copy in pageContent — treat it as what the user sees on screen.'
    : '';

  return `[page context update] ${parts.join(', ')}.${stateLine}${contentHint} Answer their next question with this page in mind; do not announce this update.`;
}

/**
 * Stable fingerprint of the context, used to decide whether a live delta is
 * needed on this turn. Key order is normalised so re-renders don't false-positive.
 */
export function contextFingerprint(ctx: PageContext): string {
  const vars = flattenContextToVariables(ctx);
  return Object.keys(vars)
    .sort()
    .map((k) => `${k}=${vars[k]}`)
    .join('|');
}

/* -------------------------------------------------------------------------- */
/* Registry                                                                   */
/* -------------------------------------------------------------------------- */

export const productRegistryEntrySchema = z.object({
  product: z.string().min(1),
  assistantId: z.string().min(1),
  displayName: z.string().min(1),
  systemPromptRef: z.string().min(1),
  tools: z.array(z.string()).default([]),
  escalation: z
    .object({
      channel: z.enum(['ticket', 'queue', 'intercom']).default('queue'),
      target: z.string().optional(),
    })
    .default({ channel: 'queue' }),
});

export type ProductRegistryEntry = z.infer<typeof productRegistryEntrySchema>;

/* -------------------------------------------------------------------------- */
/* Identity                                                                   */
/* -------------------------------------------------------------------------- */

/** What the Gateway derives from the verified host JWT. The trust boundary. */
export interface HostIdentity {
  userId: string;
  accountId?: string;
  role?: string;
  email?: string;
  /** Display name from the host session (e.g. "Jordan Hale"). */
  name?: string;
}

// LATER (actions): client-side UI action tools add an `ActionRequest` shape
// plus a per-product allowlist keyed on `PageContext.capabilities`.
