import { readFile, readdir } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TOOL_ALIASES,
  TOOL_FEATURES,
  productRegistryEntrySchema,
  type ProductFeatures,
  type ProductRegistryEntry,
} from '@ignite/agent-contract';
import { env } from './env.js';

/** Resolves paths against the gateway package root, not the compiled dist dir. */
const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const resolveFromPackage = (path: string): string => (isAbsolute(path) ? path : join(packageRoot, path));

export interface RegisteredProduct extends ProductRegistryEntry {
  /** Prompt template loaded from `systemPromptRef`, kept for reference/versioning. */
  systemPrompt: string;
  /** Vapi Squad that answers chat turns for this product; overrides assistantId when set. */
  squadId?: string;
}

/**
 * Multi-product from the start: every `registry/*.json` becomes an entry, so
 * Rallio and EverConnect are added by dropping in a file, not by code changes.
 */
/** `rallio` → `RALLIO`; `help-desk` → `HELP_DESK`. */
export const productEnvSuffix = (product: string): string => product.toUpperCase().replace(/[^A-Z0-9]+/g, '_');

const productEnv = (name: string, product: string): string | undefined => {
  const value = process.env[`${name}_${productEnvSuffix(product)}`]?.trim();
  return value ? value : undefined;
};

/**
 * Which Vapi assistant or Squad answers a product. Product-scoped env wins; the
 * global overrides apply only to products that inherit them, so a Squad set for
 * the POC can never answer for a product that opted out.
 */
function resolveVapiTarget(entry: ProductRegistryEntry): { assistantId: string; squadId?: string } {
  const scopedAssistant = productEnv('VAPI_ASSISTANT_ID', entry.product);
  const scopedSquad = productEnv('VAPI_SQUAD_ID', entry.product);
  const inherit = entry.inheritGlobalVapiTarget;
  const assistantId = scopedAssistant ?? (inherit ? env.VAPI_ASSISTANT_ID : undefined) ?? entry.assistantId;
  const squadId = scopedSquad ?? (inherit ? env.VAPI_SQUAD_ID : undefined) ?? entry.squadId;
  return { assistantId, ...(squadId ? { squadId } : {}) };
}

const E164 = /^\+[1-9]\d{6,14}$/;

/** `PHONE_NUMBER_<PRODUCT>` (E.164) overrides the registry's `phone`; the display form is derived for NANP numbers. */
function resolvePhone(entry: ProductRegistryEntry): ProductRegistryEntry['phone'] {
  const raw = productEnv('PHONE_NUMBER', entry.product);
  if (!raw) return entry.phone;
  if (!E164.test(raw)) throw new Error(`PHONE_NUMBER_${productEnvSuffix(entry.product)} must be E.164, e.g. +18555550142`);
  const nanp = raw.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return { e164: raw, display: nanp ? `(${nanp[1]}) ${nanp[2]}-${nanp[3]}` : raw };
}

/** Whether `product` may use `feature`. Unknown products have nothing. */
export function featureEnabled(product: RegisteredProduct | undefined, feature: keyof ProductFeatures): boolean {
  if (!product) return false;
  if (feature === 'relatedIssues' && !product.features.supportHistory) return false;
  if (feature === 'phone' && !product.phone) return false;
  return product.features[feature];
}

/**
 * Whether `product` may call Gateway tool `tool`: the registry lists it (aliases
 * count as their canonical name) and its feature is on.
 */
export function toolAllowed(product: RegisteredProduct, tool: string): boolean {
  const canonical = TOOL_ALIASES[tool] ?? tool;
  if (!product.tools.includes(canonical)) return false;
  const feature = TOOL_FEATURES[tool] ?? TOOL_FEATURES[canonical];
  return feature === undefined ? false : feature === null ? true : featureEnabled(product, feature);
}

export async function loadRegistry(): Promise<Map<string, RegisteredProduct>> {
  const registryDir = resolveFromPackage(env.REGISTRY_DIR);
  const files = (await readdir(registryDir)).filter((f) => f.endsWith('.json'));

  const entries = new Map<string, RegisteredProduct>();

  for (const file of files) {
    const raw = await readFile(join(registryDir, file), 'utf8');
    const parsed = productRegistryEntrySchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      throw new Error(`Invalid registry entry ${file}: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }

    const entry = parsed.data;
    const promptPath = resolveFromPackage(join(env.PROMPTS_DIR, entry.systemPromptRef));
    let systemPrompt = '';
    try {
      systemPrompt = await readFile(promptPath, 'utf8');
    } catch {
      throw new Error(`Registry entry ${file} references a missing prompt: ${entry.systemPromptRef}`);
    }

    const { assistantId, squadId } = resolveVapiTarget(entry);
    const phone = resolvePhone(entry);
    entries.set(entry.product, {
      ...entry,
      assistantId,
      ...(squadId ? { squadId } : {}),
      ...(phone ? { phone } : {}),
      systemPrompt,
    });
  }

  if (entries.size === 0) {
    throw new Error(`No registry entries found in ${registryDir}`);
  }

  return entries;
}
