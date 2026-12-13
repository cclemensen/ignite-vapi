import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// A package-local .env wins; the monorepo root file is the shared default so one
// `cp .env.example .env` serves the Gateway and the demo host together.
loadDotenv({ path: [resolve(packageRoot, '.env'), resolve(packageRoot, '../../.env')] });

const csv = (value: string): string[] =>
  value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);

const optionalFlag = z
  .enum(['true', 'false'])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === 'true'));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'uat', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  VAPI_PRIVATE_KEY: z.string().optional(),
  VAPI_ORG_ID: z.string().optional(),
  /** Public API key for browser web calls — kept on Gateway and used by the voice proxy. */
  VAPI_PUBLIC_KEY: z.string().optional(),
  VAPI_API_BASE_URL: z.string().url().default('https://api.vapi.ai'),
  /** Serves scripted replies instead of calling Vapi, for local demos without a key. */
  VAPI_MOCK: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),

  /** RS256 public key (PEM) used to verify the host app's session JWT. */
  HOST_JWT_PUBLIC_KEY: z.string().optional(),
  /** HS256 shared secret alternative, for local development hosts. */
  HOST_JWT_SECRET: z.string().optional(),
  HOST_JWT_ISSUER: z.string().optional(),
  HOST_JWT_AUDIENCE: z.string().optional(),

  ALLOWED_ORIGINS: z.string().default('http://localhost:5173').transform(csv),

  /** Shared secret Vapi presents on server-tool and webhook calls. */
  VAPI_TOOL_SECRET: z.string().optional(),
  VAPI_WEBHOOK_SECRET: z.string().optional(),

  REGISTRY_DIR: z.string().default('registry'),
  PROMPTS_DIR: z.string().default('.'),
  SESSION_TTL_MINUTES: z.coerce.number().int().positive().default(120),

  /** Directory of markdown the search_knowledge tool indexes (repo-root knowledge/ by default). */
  KNOWLEDGE_DIR: z.string().default('../../knowledge'),
  /** Fills the [onboarding access email] placeholder in the corpus. */
  KB_ACCESS_EMAIL: z.string().optional(),
  /**
   * Knowledge gates, applied at load so excluded content never enters the index.
   * Demo (fictional Acme) defaults on in development/test only; draft and
   * proposed-state content default off everywhere. Production refuses all three.
   */
  KNOWLEDGE_INCLUDE_DEMO: optionalFlag,
  KNOWLEDGE_INCLUDE_DRAFT: optionalFlag,
  KNOWLEDGE_INCLUDE_PROPOSED: optionalFlag,
  /**
   * Assistant ids allowed to retrieve `knowledge_type: operational`. Empty =
   * nobody — the tool argument alone never grants operational access.
   */
  KNOWLEDGE_OPERATIONAL_ASSISTANT_IDS: z.string().default('').transform(csv),
  /**
   * Assistant ids that default `domain` to `onboarding` when the tool omits it
   * (Onboarding Specialist). Other assistants default to `support`.
   */
  KNOWLEDGE_ONBOARDING_ASSISTANT_IDS: z.string().default('').transform(csv),

  /** Read-only Rallio lookups (server-side only). */
  RALLIO_API_KEY: z.string().optional(),
  RALLIO_API_BASE_URL: z.string().url().optional(),

  /**
   * Overrides every registry entry's assistantId — handy for pointing the
   * Gateway at a test assistant without editing the committed registry.
   */
  VAPI_ASSISTANT_ID: z.string().optional(),
  /**
   * When set, chat and browser voice use this Vapi Squad instead of a single
   * assistant (Router + knowledge handoffs). Falls back to assistantId when unset.
   */
  VAPI_SQUAD_ID: z.string().optional(),

  /**
   * Intercom relay (POC): human handoff lands in the Intercom inbox; replies flow
   * back into the chat. Use the Rallio [TEST] workspace token here.
   * Do NOT put the production Articles/sync token in this variable — that belongs
   * only in INTERCOM_ARTICLES_TOKEN for `pnpm sync:rallio-help` (not loaded by Gateway).
   */
  INTERCOM_ACCESS_TOKEN: z.string().optional(),
  /** App client secret — verifies the X-Hub-Signature on Intercom webhooks. */
  INTERCOM_CLIENT_SECRET: z.string().optional(),
  /** Admin that authors the internal transcript note. Defaults to the token's own admin (GET /me). */
  INTERCOM_ADMIN_ID: z.string().optional(),
  INTERCOM_API_BASE_URL: z.string().url().default('https://api.intercom.io'),
  INTERCOM_API_VERSION: z.string().default('2.11'),

  /**
   * Public demo session minter (`GET /api/session`). Anyone who can reach the
   * Gateway can mint a host token while this is on, so it defaults on only in
   * development/test. Tokens it mints are marked `simulated` and confined to
   * `sim_*` identities, and are rejected once this is turned off.
   */
  DEMO_SESSION_ENABLED: optionalFlag,

  /** Demo-only mock team inbox for escalation round-trip. Default off. */
  DEMO_MOCK_SUPPORT_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),

  /** When set, serve the built onboarding demo static files from this directory at /. */
  DEMO_STATIC_DIR: z.string().optional(),
  /** When set, serve the built Rallio assistant (embed.js + demo page) from this directory at /rallio/. */
  RALLIO_STATIC_DIR: z.string().optional(),
});

// `.env.example` ships keys with empty values; treat those as unset rather than
// as an empty string that fails validation.
const presentEnv = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== undefined && value.trim() !== ''),
);

const parsed = envSchema.safeParse(presentEnv);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
  throw new Error(`Invalid Gateway environment:\n${issues}`);
}

export const env = parsed.data;
export type Env = typeof env;

export const isProduction = env.NODE_ENV === 'production';

const isLocal = env.NODE_ENV === 'development' || env.NODE_ENV === 'test';

/** Resolved knowledge gates — see KNOWLEDGE_INCLUDE_* above. */
export const knowledgeGates = {
  includeDemo: env.KNOWLEDGE_INCLUDE_DEMO ?? isLocal,
  includeDraft: env.KNOWLEDGE_INCLUDE_DRAFT ?? false,
  includeProposed: env.KNOWLEDGE_INCLUDE_PROPOSED ?? false,
};

/** Whether `GET /api/session` mints tokens and simulated tokens are accepted. */
export const demoSessionsEnabled = (): boolean => env.DEMO_SESSION_ENABLED ?? isLocal;

export const canRetrieveOperational = (assistantId: string | undefined): boolean =>
  Boolean(assistantId && env.KNOWLEDGE_OPERATIONAL_ASSISTANT_IDS.includes(assistantId));

export const isOnboardingAssistant = (assistantId: string | undefined): boolean =>
  Boolean(assistantId && env.KNOWLEDGE_ONBOARDING_ASSISTANT_IDS.includes(assistantId));

/**
 * Fails fast on config that is optional locally but required once the Gateway
 * is exposed — better to refuse to boot than to run prod with dev shortcuts.
 */
export function assertDeployableConfig(): string[] {
  const warnings: string[] = [];
  const require = (ok: boolean, message: string) => {
    if (ok) return;
    if (isProduction) throw new Error(`Refusing to start in production: ${message}`);
    warnings.push(message);
  };

  require(env.VAPI_MOCK || Boolean(env.VAPI_PRIVATE_KEY), 'VAPI_PRIVATE_KEY is not set (set VAPI_MOCK=true to run without Vapi)');
  require(
    Boolean(env.HOST_JWT_PUBLIC_KEY || env.HOST_JWT_SECRET),
    'no host JWT verification key set (HOST_JWT_PUBLIC_KEY or HOST_JWT_SECRET) — host tokens cannot be verified',
  );
  require(Boolean(env.VAPI_TOOL_SECRET), 'VAPI_TOOL_SECRET is not set — server-tool endpoints are unauthenticated');
  require(!isProduction || !env.VAPI_MOCK, 'VAPI_MOCK must be false in production');
  require(!isProduction || !knowledgeGates.includeDemo, 'KNOWLEDGE_INCLUDE_DEMO must be false in production');
  require(!isProduction || !knowledgeGates.includeDraft, 'KNOWLEDGE_INCLUDE_DRAFT must be false in production');
  require(!isProduction || !knowledgeGates.includeProposed, 'KNOWLEDGE_INCLUDE_PROPOSED must be false in production');

  if (isProduction && demoSessionsEnabled()) {
    warnings.push('DEMO_SESSION_ENABLED is on — GET /api/session mints simulated host tokens for anyone (demo deploys only)');
  }

  if (isProduction && (!env.RALLIO_API_KEY || !env.RALLIO_API_BASE_URL)) {
    warnings.push('RALLIO_API_KEY / RALLIO_API_BASE_URL not set — query_rallio_account will return found: false');
  }

  return warnings;
}
