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

/**
 * Which conversation a chat message belongs to. `assistant` always goes to the
 * AI; `team` goes to the human support thread (opening one if needed). Omitted =
 * legacy single-thread behavior: the AI, unless a handoff is open.
 */
export type ChatChannel = 'assistant' | 'team';
export const chatChannelSchema = z.enum(['assistant', 'team']);

/** Default assistant chat when the client sends no `threadId`. */
export const DEFAULT_THREAD_ID = 'main';
export const threadIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'threadId must be 1–64 letters, digits, _ or -');

export interface ChatRequest {
  product: string;
  channel?: ChatChannel;
  /**
   * Which assistant chat this message belongs to. Each chat keeps its own AI
   * conversation (and context deltas); all chats share the session's identity,
   * transcript, and Team thread. Ignored for `team` messages.
   */
  threadId?: string;
  /** Omitted on the first turn; the Gateway returns one to continue with. */
  sessionId?: string;
  message: string;
  /** Current context, sent every turn. */
  context: PageContext;
}

export const chatRequestSchema = z.object({
  product: z.string().min(1),
  channel: chatChannelSchema.optional(),
  threadId: threadIdSchema.optional(),
  sessionId: z.string().min(1).optional(),
  message: z.string().min(1).max(4000),
  context: pageContextSchema,
}) satisfies z.ZodType<ChatRequest, z.ZodTypeDef, unknown>;

/**
 * `relayed` = the message went to a human teammate (handoff active), so no assistant reply follows.
 * `sources` = JSON `KnowledgeSource[]` for the help-center articles the answer drew on.
 */
export type ChatChunkType = 'token' | 'done' | 'escalated' | 'relayed' | 'sources' | 'error';

/** A screenshot from a help-center article. */
export interface KnowledgeImage {
  url: string;
  alt?: string;
}

/** A help-center article an answer drew on, shown under the answer. */
export interface KnowledgeSource {
  title: string;
  url: string;
  /** Screenshots from the section the answer drew on, in article order. */
  images?: KnowledgeImage[];
}

export interface ChatChunk {
  type: ChatChunkType;
  sessionId: string;
  data?: string;
}

export const chatChunkSchema = z.object({
  type: z.enum(['token', 'done', 'escalated', 'relayed', 'sources', 'error']),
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
  /** Where it was routed: 'intercom', 'queue', or 'ticket'. */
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
export const TOOL_GET_SUPPORT_HISTORY = 'get_support_history';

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

/** Reserved `brands` value for knowledge that applies to every brand. */
export const KNOWLEDGE_ALL_BRANDS = 'all';

/** `customer` is safe to relay to the customer; `operational` is internal staff guidance. */
export const knowledgeTypeSchema = z.enum(['customer', 'operational']);
export type KnowledgeType = z.infer<typeof knowledgeTypeSchema>;

/** Retrieval domain: support help content, onboarding how-tos, or demo/fictional data. */
export const knowledgeDomainSchema = z.enum(['support', 'onboarding', 'demo']);
export type KnowledgeDomain = z.infer<typeof knowledgeDomainSchema>;

export const knowledgeStateSchema = z.enum(['current', 'proposed']);
export type KnowledgeState = z.infer<typeof knowledgeStateSchema>;

export const knowledgeReviewStatusSchema = z.enum(['draft', 'approved']);
export type KnowledgeReviewStatus = z.infer<typeof knowledgeReviewStatusSchema>;

export const searchKnowledgeArgsSchema = z.object({
  query: z.string().min(1),
  topK: z.number().int().positive().max(5).optional(),
  /**
   * Brand the customer named, used to filter knowledge only. Never grants
   * account access — verified host identity takes precedence when present.
   */
  brand: z.string().min(1).optional(),
  /** Defaults to `customer`; `operational` returns internal guidance only. */
  knowledge_type: knowledgeTypeSchema.optional(),
  /** Defaults to `support`, or `onboarding` for allowlisted Onboarding Specialist assistants. */
  domain: knowledgeDomainSchema.optional(),
});
export type SearchKnowledgeArgs = z.infer<typeof searchKnowledgeArgsSchema>;

export interface KnowledgeChunk {
  /** Slug of the heading, e.g. `google-ads-customer-id-cid`. */
  id: string;
  /** The `###` heading text. */
  title: string;
  /** Parent article title (`#` heading or frontmatter `title`). */
  articleTitle?: string;
  /** The parent `##` section. */
  category: string;
  /** What / Why / Where / Reference — placeholders already resolved. */
  body: string;
  /** Canonical brand ids from `knowledge/brands.json`, or `['all']`. */
  brands?: string[];
  domain?: KnowledgeDomain;
  knowledgeType?: KnowledgeType;
  /** Public page the chunk was synced from, when there is one. */
  sourceUrl?: string;
  /** Screenshots in this section, in order. Not part of `body`, so the model never reads the links. */
  images?: KnowledgeImage[];
}

export type KnowledgeBrandSource = 'verified' | 'host' | 'argument' | 'query' | 'none';

export interface SearchKnowledgeResult {
  chunks: KnowledgeChunk[];
  /** Brands the results were filtered to; empty when the brand is unknown. */
  brandContext?: { brands: string[]; source: KnowledgeBrandSource };
  /**
   * True when brand-specific entries matched but were withheld because the
   * customer's brand is unknown. Ask which brand they work with, then search again.
   */
  brandClarificationRequired?: boolean;
  /** Display names of the brands whose entries were withheld. */
  candidateBrands?: string[];
  /** Set when `knowledge_type: operational` was requested but the calling assistant is not authorized. */
  operationalAccessDenied?: boolean;
  /** Present when Help Desk entries are returned: whether this customer's plan includes Help Desk. */
  customerCoverage?: CustomerCoverage;
}

/**
 * What the customer's plan covers. `unknown` until a real entitlement source is
 * connected; `simulated` values come from the demo's Developer panel only.
 */
export interface CustomerCoverage {
  helpDesk: 'included' | 'not_included' | 'unknown';
  source: 'simulated' | 'none';
}

/** `get_support_history`: the customer comes from the verified session, never from the model. */
export const getSupportHistoryArgsSchema = z.object({
  limit: z.coerce.number().int().min(1).max(5).optional(),
});
export type GetSupportHistoryArgs = z.infer<typeof getSupportHistoryArgsSchema>;

export interface SupportHistoryMessage {
  from: 'customer' | 'teammate' | 'bot';
  /** Teammate or bot display name; never set for the customer. */
  name?: string;
  at?: string;
  text: string;
}

export interface SupportHistoryConversation {
  id: string;
  /** Intercom state: open, closed, snoozed. */
  status: string;
  subject?: string;
  startedAt?: string;
  lastActivityAt?: string;
  /** True for the conversation the customer has open with the team right now. */
  current?: boolean;
  /** Middle messages dropped to keep the result short. */
  omittedMessages: number;
  messages: SupportHistoryMessage[];
}

export interface SupportHistoryResult {
  found: boolean;
  source: 'intercom';
  conversations: SupportHistoryConversation[];
  note?: string;
  error?: string;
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
      'Search the knowledge corpus: brand help centers (Five Star Rated, Best Pick Reports) and onboarding data-element how-tos. Results are filtered to the customer\'s brand. If brandClarificationRequired is true, ask which brand the customer works with and search again with `brand` set. Use specific queries; call more than once when a question spans topics.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: "The user's question or the topic to retrieve (e.g. submit a lead dispute, qualification policy)." },
        topK: { type: 'number', description: 'Max entries to return (default 5).' },
        brand: { type: 'string', description: 'Brand the customer said they work with (e.g. Five Star Rated, Best Pick Reports). Filters knowledge only.' },
        knowledge_type: { type: 'string', enum: ['customer', 'operational'], description: 'Defaults to customer. operational is internal staff guidance — never read it to the customer verbatim.' },
        domain: { type: 'string', enum: ['support', 'onboarding'], description: 'Defaults to support. Pass onboarding for Onboarding Specialist how-tos. Omitting is fine for Onboarding Specialist assistants listed in KNOWLEDGE_ONBOARDING_ASSISTANT_IDS.' },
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
  [TOOL_GET_SUPPORT_HISTORY]: {
    name: TOOL_GET_SUPPORT_HISTORY,
    description:
      "Fetch this customer's recent past conversations with the support team (Intercom): subject, status, dates, and the customer-visible messages. Call when the customer refers to an earlier conversation or ticket (\"like I asked last week\", \"is my issue fixed\"), or before handing off to a person so you can mention what was already tried. Summarize — don't read transcripts back verbatim. Takes no identifying arguments — the customer is established by the Gateway.",
    parameters: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'How many recent conversations to return (1–5, default 3).' },
      },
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

/**
 * Per-product capability flags. Each maps to Gateway routes and tools:
 * - voice: `/v1/voice/*`
 * - escalation: `escalate_to_human` (and aliases), `/v1/handoff`, team messages
 * - supportHistory: `get_support_history`, `/v1/support/history`
 * - relatedIssues: `/v1/support/related` (needs supportHistory)
 * - sourceReferences: `sources` chat frames
 * - accountData: `query_rallio_account`, `get_client_performance`
 * - phone: the widget's "Call" control (needs a configured `phone`)
 */
export const productFeaturesSchema = z.object({
  voice: z.boolean().default(true),
  escalation: z.boolean().default(true),
  supportHistory: z.boolean().default(true),
  relatedIssues: z.boolean().default(true),
  sourceReferences: z.boolean().default(true),
  accountData: z.boolean().default(true),
  phone: z.boolean().default(true),
});
export type ProductFeatures = z.infer<typeof productFeaturesSchema>;

/** Gateway tool → the feature that must be on for a product to call it. `null` = always available. */
export const TOOL_FEATURES: Record<string, keyof ProductFeatures | null> = {
  get_context: null,
  search_knowledge: null,
  escalate_to_human: 'escalation',
  escalate_human: 'escalation',
  handoff_to_human: 'escalation',
  get_support_history: 'supportHistory',
  query_rallio_account: 'accountData',
  get_client_performance: 'accountData',
};

/** Tool route aliases that share one registry entry name. */
export const TOOL_ALIASES: Record<string, string> = {
  escalate_human: 'escalate_to_human',
  handoff_to_human: 'escalate_to_human',
};

export const productRegistryEntrySchema = z.object({
  product: z.string().min(1),
  assistantId: z.string().min(1),
  /** Vapi Squad that answers this product (chat and voice). Product env and inherited globals win. */
  squadId: z.string().min(1).optional(),
  displayName: z.string().min(1),
  systemPromptRef: z.string().min(1),
  tools: z.array(z.string()).default([]),
  /**
   * When set, `search_knowledge` for this product returns only these corpus
   * folders (the first path segment under `knowledge/`, e.g. `rallio-help`).
   */
  knowledgeCorpora: z.array(z.string().min(1)).optional(),
  escalation: z
    .object({
      channel: z.enum(['ticket', 'queue', 'intercom']).default('queue'),
      target: z.string().optional(),
      /** Shown to the customer once the handoff lands. Defaults to the Team-tab wording. */
      connectedMessage: z.string().min(1).optional(),
    })
    .default({ channel: 'queue' }),
  /**
   * Capabilities this product exposes. Omitted flags are on, so existing
   * products keep everything. A flag that is off is refused by the Gateway
   * (tool endpoints, voice, handoff and history routes), not only hidden.
   */
  features: productFeaturesSchema.default({}),
  /**
   * When false, the global `VAPI_ASSISTANT_ID` / `VAPI_SQUAD_ID` overrides do not
   * apply; only `VAPI_ASSISTANT_ID_<PRODUCT>` / `VAPI_SQUAD_ID_<PRODUCT>` do.
   * Lets one Gateway serve a Squad-backed product and a single-assistant one.
   */
  inheritGlobalVapiTarget: z.boolean().default(true),
  /** Assistant phone line shown by the widget's "Call" control. Env `PHONE_NUMBER_<PRODUCT>` overrides. */
  phone: z
    .object({
      /** E.164, e.g. +18555550142. */
      e164: z.string().regex(/^\+[1-9]\d{6,14}$/),
      /** As shown, e.g. (855) 555-0142. */
      display: z.string().min(1),
    })
    .optional(),
});

export type ProductRegistryEntry = z.infer<typeof productRegistryEntrySchema>;

/** Public, non-secret product settings the widget reads at boot (`GET /v1/products/:product/config`). */
export interface ProductPublicConfig {
  product: string;
  displayName: string;
  features: ProductFeatures;
  phone?: { e164: string; display: string };
}

/* -------------------------------------------------------------------------- */
/* Handoff and support history (widget routes)                                */
/* -------------------------------------------------------------------------- */

/** The customer chose "Contact support" and agreed to share the conversation. */
export const handoffRequestSchema = z.object({
  product: z.string().min(1),
  sessionId: z.string().min(1).optional(),
  context: pageContextSchema,
});
export type HandoffRequest = z.infer<typeof handoffRequestSchema>;

export interface HandoffResponse {
  sessionId: string;
  delivered: boolean;
  message: string;
}

export const supportHistoryListQuerySchema = z.object({
  product: z.string().min(1),
});

export interface SupportHistoryListResponse {
  found: boolean;
  conversations: SupportHistoryConversation[];
  error?: string;
}

/** Looks for an earlier support conversation about the same thing as `query`. */
export const relatedSupportRequestSchema = z.object({
  product: z.string().min(1),
  query: z.string().min(1).max(4000),
});

export interface RelatedSupportResponse {
  match?: SupportHistoryConversation;
}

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
  /**
   * Brands from the verified token's `brand`/`brands` claim. Used to filter
   * knowledge only — never as evidence of account access or service eligibility.
   */
  brands?: string[];
  /**
   * Minted by the Gateway's demo `/api/session` endpoint. A simulated identity is
   * a `sim_*` stand-in: it must never be matched to a real customer record.
   */
  simulated?: boolean;
}

// LATER (actions): client-side UI action tools add an `ActionRequest` shape
// plus a per-product allowlist keyed on `PageContext.capabilities`.
