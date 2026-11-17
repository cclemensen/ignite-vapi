import { readFile, readdir } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { KnowledgeChunk, SearchKnowledgeResult } from '@ignite/agent-contract';
import { env } from './env.js';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLACEHOLDER = '[onboarding access email]';
const FALLBACK_ACCESS_EMAIL = 'the access email your onboarding specialist provides';

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
  'may', 'might', 'must', 'shall', 'can', 'need', 'i', 'me', 'my', 'we', 'our', 'you', 'your', 'it',
  'its', 'they', 'them', 'their', 'this', 'that', 'these', 'those', 'what', 'which', 'who', 'whom',
  'how', 'where', 'when', 'why', 'find', 'get', 'give', 'grant', 'access', 'about',
]);

let corpus: KnowledgeChunk[] = [];

const resolveKnowledgeDir = (): string =>
  isAbsolute(env.KNOWLEDGE_DIR) ? env.KNOWLEDGE_DIR : resolve(packageRoot, env.KNOWLEDGE_DIR);

/** Slugify a `###` heading into a stable chunk id. */
export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

/** Replace corpus placeholders so the agent never reads raw tokens aloud. */
function resolvePlaceholders(body: string): string {
  const email = env.KB_ACCESS_EMAIL ?? FALLBACK_ACCESS_EMAIL;
  return body.replaceAll(PLACEHOLDER, email);
}

/**
 * Split one markdown file into chunks at `###` headings. The parent `##` becomes
 * `category`; everything until the next `###`/`##` is `body`.
 * `idPrefix` (file slug) is prepended so headings in different files cannot collide.
 */
export function parseMarkdownChunks(content: string, idPrefix = ''): KnowledgeChunk[] {
  const chunks: KnowledgeChunk[] = [];
  let category = '';
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';

    if (line.startsWith('## ') && !line.startsWith('### ')) {
      category = line.slice(3).trim();
      continue;
    }

    if (!line.startsWith('### ')) continue;

    const title = line.slice(4).trim();
    const bodyLines: string[] = [];
    i += 1;

    while (i < lines.length) {
      const next = lines[i] ?? '';
      if (next.startsWith('### ') || (next.startsWith('## ') && !next.startsWith('### '))) break;
      bodyLines.push(next);
      i += 1;
    }
    i -= 1;

    const body = resolvePlaceholders(bodyLines.join('\n').trim());
    if (!body) continue;

    const id = idPrefix ? `${idPrefix}-${slugifyTitle(title)}` : slugifyTitle(title);
    chunks.push({ id, title, category, body });
  }

  return chunks;
}

/** Turn `acme/client-profile.md` into `acme-client-profile` for collision-safe chunk ids. */
export function knowledgeFileSlug(relativePath: string): string {
  return relativePath
    .replace(/\.md$/i, '')
    .split(/[/\\]+/)
    .map((part) => slugifyTitle(part))
    .filter(Boolean)
    .join('-');
}

/** Lowercase tokenization with punctuation stripped and stopwords dropped. */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
}

/**
 * Keyword ranker for the markdown corpus. Swap this function for an
 * embedding-based ranker later without touching callers.
 */
function rankChunks(query: string, chunks: KnowledgeChunk[], topK: number): KnowledgeChunk[] {
  const terms = tokenize(query);
  if (terms.length === 0) return [];

  return chunks
    .map((chunk) => {
      const titleLower = chunk.title.toLowerCase();
      const haystack = `${chunk.title} ${chunk.category} ${chunk.body}`.toLowerCase();
      const titleTokens = new Set(tokenize(chunk.title));

      let score = 0;
      for (const term of terms) {
        if (titleTokens.has(term)) score += 4;
        if (titleLower.includes(term)) score += 3;
        if (haystack.includes(term)) score += 1;
      }
      return { chunk, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.chunk.title.localeCompare(b.chunk.title))
    .slice(0, topK)
    .map(({ chunk }) => chunk);
}

/** Load every `*.md` under KNOWLEDGE_DIR (including subfolders). Called once at boot. */
export async function loadKnowledge(): Promise<void> {
  const dir = resolveKnowledgeDir();
  const files = (await readdir(dir, { recursive: true }))
    .filter((name) => {
      if (!name.endsWith('.md')) return false;
      const normalized = name.replace(/\\/g, '/');
      if (normalized.includes('/_archived/') || normalized.startsWith('_archived/')) return false;
      if (normalized.endsWith('/README.md') || normalized === 'README.md') return false;
      return true;
    })
    .sort();
  if (files.length === 0) {
    throw new Error(`No markdown files found in knowledge directory: ${dir}`);
  }

  const chunks: KnowledgeChunk[] = [];
  for (const file of files) {
    const content = await readFile(join(dir, file), 'utf8');
    chunks.push(...parseMarkdownChunks(content, knowledgeFileSlug(file)));
  }

  if (chunks.length === 0) {
    throw new Error(`Knowledge directory ${dir} has markdown files but no ### chunks were parsed`);
  }

  corpus = chunks;
}

/** Reload the corpus from disk (e.g. after an edit without a full restart). */
export async function reloadKnowledge(): Promise<void> {
  await loadKnowledge();
}

/** Search the in-memory corpus. No session identity needed — generic help content. */
export function searchKnowledge(query: string, topK = 5): SearchKnowledgeResult {
  return { chunks: rankChunks(query, corpus, topK) };
}

export function knowledgeEntryCount(): number {
  return corpus.length;
}
