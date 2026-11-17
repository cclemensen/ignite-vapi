import { readFile, readdir } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { productRegistryEntrySchema, type ProductRegistryEntry } from '@ignite/agent-contract';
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

    entries.set(entry.product, {
      ...entry,
      ...(env.VAPI_ASSISTANT_ID ? { assistantId: env.VAPI_ASSISTANT_ID } : {}),
      ...(env.VAPI_SQUAD_ID ? { squadId: env.VAPI_SQUAD_ID } : {}),
      systemPrompt,
    });
  }

  if (entries.size === 0) {
    throw new Error(`No registry entries found in ${registryDir}`);
  }

  return entries;
}
