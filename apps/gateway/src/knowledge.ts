import { readFile, readdir } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  KNOWLEDGE_ALL_BRANDS,
  knowledgeDomainSchema,
  knowledgeReviewStatusSchema,
  knowledgeStateSchema,
  knowledgeTypeSchema,
  type KnowledgeBrandSource,
  type KnowledgeChunk,
  type KnowledgeDomain,
  type KnowledgeImage,
  type KnowledgeReviewStatus,
  type KnowledgeState,
  type KnowledgeType,
  type SearchKnowledgeResult,
} from '@ignite/agent-contract';
import { env, knowledgeGates } from './env.js';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PLACEHOLDER = '[onboarding access email]';
const FALLBACK_ACCESS_EMAIL = 'the access email your onboarding specialist provides';
const BRANDS_FILE = 'brands.json';
const CORPUS_FILE = '_corpus.json';

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'is', 'are', 'was', 'were',
  'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should',
  'may', 'might', 'must', 'shall', 'can', 'need', 'i', 'me', 'my', 'we', 'our', 'you', 'your', 'it',
  'its', 'they', 'them', 'their', 'this', 'that', 'these', 'those', 'what', 'which', 'who', 'whom',
  'how', 'where', 'when', 'why', 'find', 'get', 'give', 'grant', 'access', 'about',
]);

export interface KnowledgeMetadata {
  brands: string[];
  domain: KnowledgeDomain;
  knowledgeType: KnowledgeType;
  state: KnowledgeState;
  reviewStatus: KnowledgeReviewStatus;
  services: string[];
  customerProfiles: string[];
  requestTypes: string[];
  sourceDoc?: string;
  sourceSection?: string;
  sourceUrl?: string;
}

interface IndexedChunk {
  chunk: KnowledgeChunk;
  meta: KnowledgeMetadata;
  file: string;
  /** First path segment under `knowledge/`, e.g. `rallio-help`. Empty for root files. */
  corpus: string;
}

interface BrandEntry {
  id: string;
  name: string;
  aliases: string[];
  queryAliases: string[];
}

export interface KnowledgeLoadOptions {
  dir?: string;
  includeDemo?: boolean;
  includeDraft?: boolean;
  includeProposed?: boolean;
}

export interface KnowledgeStats {
  entries: number;
  byBrand: Record<string, number>;
  byDomain: Record<string, number>;
  byKnowledgeType: Record<string, number>;
  excluded: { demo: number; draft: number; proposed: number; invalid: number };
  gates: { includeDemo: boolean; includeDraft: boolean; includeProposed: boolean };
}

export interface KnowledgeLoadReport {
  stats: KnowledgeStats;
  /** Files skipped for missing or invalid metadata. */
  warnings: string[];
}

let corpus: IndexedChunk[] = [];
let brandRegistry: BrandEntry[] = [];
let stats: KnowledgeStats = emptyStats({ includeDemo: false, includeDraft: false, includeProposed: false });

function emptyStats(gates: KnowledgeStats['gates']): KnowledgeStats {
  return {
    entries: 0,
    byBrand: {},
    byDomain: {},
    byKnowledgeType: {},
    excluded: { demo: 0, draft: 0, proposed: 0, invalid: 0 },
    gates,
  };
}

const resolveKnowledgeDir = (dir = env.KNOWLEDGE_DIR): string => (isAbsolute(dir) ? dir : resolve(packageRoot, dir));

/** Slugify a `###` heading into a stable chunk id. */
function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

/** Some synced help centers wrap whole headings in `**…**`; the model should see plain titles. */
const headingText = (line: string, marker: '## ' | '### '): string =>
  line
    .slice(marker.length)
    .trim()
    .replace(/^(\*\*|__)(.+)\1$/, '$2')
    .trim();

/** Replace corpus placeholders so the agent never reads raw tokens aloud. */
function resolvePlaceholders(body: string): string {
  const email = env.KB_ACCESS_EMAIL ?? FALLBACK_ACCESS_EMAIL;
  return body.replaceAll(PLACEHOLDER, email);
}

/**
 * Parses the leading `---` block. Supports the subset the corpus uses:
 * `key: value`, JSON-quoted strings, and `[a, b]` lists (quoted or bare).
 */
export function parseFrontmatter(content: string): { data: Record<string, unknown>; body: string } {
  const normalized = content.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) return { data: {}, body: normalized };
  const end = normalized.indexOf('\n---', 4);
  if (end === -1) return { data: {}, body: normalized };

  const data: Record<string, unknown> = {};
  for (const line of normalized.slice(4, end).split('\n')) {
    const match = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!match) continue;
    data[match[1]!] = parseFrontmatterValue(match[2]!.trim());
  }
  const bodyStart = normalized.indexOf('\n', end + 1);
  return { data, body: bodyStart === -1 ? '' : normalized.slice(bodyStart + 1) };
}

function parseFrontmatterValue(raw: string): unknown {
  if (raw.startsWith('"') || raw.startsWith('[') || raw.startsWith('{')) {
    try {
      return JSON.parse(raw);
    } catch {
      if (raw.startsWith('[') && raw.endsWith(']')) {
        return raw
          .slice(1, -1)
          .split(',')
          .map((v) => v.trim().replace(/^['"]|['"]$/g, ''))
          .filter(Boolean);
      }
    }
  }
  return raw.replace(/^'|'$/g, '');
}

/** Parent article title from frontmatter `title`, else the first `# ` heading. */
function resolveArticleTitle(content: string): string | undefined {
  const { data, body } = parseFrontmatter(content);
  const fromFrontmatter = typeof data['title'] === 'string' ? data['title'].trim() : '';
  if (fromFrontmatter) return fromFrontmatter;
  const match = body.match(/^#\s+(.+)$/m);
  return match?.[1]?.trim() || undefined;
}

/**
 * Split one markdown file into chunks at `###` headings. The parent `##` becomes
 * `category`; everything until the next `###`/`##` is `body`.
 * `idPrefix` (file slug) is prepended so headings in different files cannot collide.
 */
const MARKDOWN_IMAGE = /!\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g;

/** Moves `![alt](https://…)` images out of a section's text, keeping their order. */
function splitImages(markdown: string): { text: string; images: KnowledgeImage[] } {
  const images: KnowledgeImage[] = [];
  const text = markdown
    .replace(MARKDOWN_IMAGE, (_match, alt: string, url: string) => {
      images.push({ url, ...(alt.trim() ? { alt: alt.trim() } : {}) });
      return '';
    })
    .replace(/\n[ \t]*(?=\n)/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
  return { text, images };
}

function parseMarkdownChunks(content: string, idPrefix = ''): KnowledgeChunk[] {
  const chunks: KnowledgeChunk[] = [];
  let category = '';
  const { body: markdown } = parseFrontmatter(content);
  const articleTitle = resolveArticleTitle(content);
  const lines = markdown.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';

    if (line.startsWith('## ')) {
      category = headingText(line, '## ');
      continue;
    }

    if (!line.startsWith('### ')) continue;

    const title = headingText(line, '### ');
    const bodyLines: string[] = [];
    i += 1;

    while (i < lines.length) {
      const next = lines[i] ?? '';
      if (next.startsWith('### ') || next.startsWith('## ')) break;
      bodyLines.push(next);
      i += 1;
    }
    i -= 1;

    const { text, images } = splitImages(bodyLines.join('\n'));
    const body = resolvePlaceholders(text.trim());
    if (!body) continue;

    const id = idPrefix ? `${idPrefix}-${slugifyTitle(title)}` : slugifyTitle(title);
    chunks.push({
      id,
      title,
      category,
      body,
      ...(articleTitle ? { articleTitle } : {}),
      ...(images.length ? { images } : {}),
    });
  }

  return chunks;
}

/** Turn `acme/client-profile.md` into `acme-client-profile` for collision-safe chunk ids. */
function knowledgeFileSlug(relativePath: string): string {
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
 * Keyword ranker for the markdown corpus. Matching is whole-token only (no
 * substring hits like "model" inside "remodeling"). Swap this function for an
 * embedding-based ranker later without touching callers.
 *
 * When `preferBrandSpecific` is set (known customer brand), brand-tagged chunks
 * outrank universal `[all]` ties so platform help does not crowd out directory KB.
 */
function rankChunks(
  query: string,
  items: IndexedChunk[],
  topK: number,
  options: { preferBrandSpecific?: boolean } = {},
): IndexedChunk[] {
  const terms = tokenize(query);
  if (terms.length === 0) return [];
  const preferBrandSpecific = Boolean(options.preferBrandSpecific);

  return items
    .map((item) => {
      const { chunk } = item;
      const headingTokens = new Set(tokenize(chunk.title));
      const articleTokens = new Set(tokenize(chunk.articleTitle ?? ''));
      const categoryTokens = new Set(tokenize(chunk.category));
      const bodyTokens = new Set(tokenize(chunk.body));

      let score = 0;
      for (const term of terms) {
        if (articleTokens.has(term)) score += 5;
        if (headingTokens.has(term)) score += 4;
        if (categoryTokens.has(term)) score += 2;
        if (bodyTokens.has(term)) score += 1;
      }
      // Only boost chunks that already matched — do not invent hits for unrelated brand docs.
      if (score > 0 && preferBrandSpecific && !isUniversal(item)) score += 2;
      return { item, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (preferBrandSpecific) {
        const aAll = Number(isUniversal(a.item));
        const bAll = Number(isUniversal(b.item));
        if (aAll !== bAll) return aAll - bAll;
      }
      return a.item.chunk.title.localeCompare(b.item.chunk.title);
    })
    .slice(0, topK)
    .map(({ item }) => item);
}

/* -------------------------------------------------------------------------- */
/* Brands                                                                     */
/* -------------------------------------------------------------------------- */

const normalizeAlias = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function parseBrandRegistry(raw: string): BrandEntry[] {
  const parsed = JSON.parse(raw) as { brands?: Array<Partial<BrandEntry>> };
  if (!Array.isArray(parsed.brands) || parsed.brands.length === 0) {
    throw new Error(`${BRANDS_FILE} must list at least one brand`);
  }
  return parsed.brands.map((b) => {
    if (!b.id || !b.name) throw new Error(`${BRANDS_FILE}: every brand needs an id and a name`);
    if (b.id === KNOWLEDGE_ALL_BRANDS) throw new Error(`${BRANDS_FILE}: "${KNOWLEDGE_ALL_BRANDS}" is reserved`);
    return {
      id: b.id,
      name: b.name,
      aliases: [b.id, b.name, ...(b.aliases ?? [])].map(normalizeAlias),
      queryAliases: (b.queryAliases ?? []).map(normalizeAlias),
    };
  });
}

/** Map a brand id, name, or alias to its canonical id. Unknown values return undefined. */
export function normalizeBrand(value: string): string | undefined {
  const key = normalizeAlias(value);
  if (!key) return undefined;
  return brandRegistry.find((b) => b.aliases.includes(key))?.id;
}

const normalizeBrandList = (values: Array<string | undefined> | undefined): string[] => [
  ...new Set((values ?? []).flatMap((v) => (v ? [normalizeBrand(v)] : [])).filter((v): v is string => Boolean(v))),
];

/** Brands named in free text, matched on whole words against `queryAliases`. */
function detectBrandsInText(text: string): string[] {
  const padded = ` ${normalizeAlias(text)} `;
  return brandRegistry.filter((b) => b.queryAliases.some((alias) => padded.includes(` ${alias} `))).map((b) => b.id);
}

export function brandDisplayName(id: string): string {
  return brandRegistry.find((b) => b.id === id)?.name ?? id;
}

/** Reads `brand` (string) or `brands` (string[]) from host page-context state. */
export function hostBrandValues(state: Record<string, unknown> | undefined): string[] | undefined {
  if (!state) return undefined;
  const values = [state['brand'], ...(Array.isArray(state['brands']) ? state['brands'] : [state['brands']])];
  const strings = values.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  return strings.length > 0 ? strings : undefined;
}

export interface BrandSignals {
  /** From the verified host JWT. */
  verified?: string[] | undefined;
  /** From host page context (`state.brand` / `state.brands`). */
  host?: string[] | undefined;
  /** The `brand` tool argument. */
  argument?: string | undefined;
  /** The search query text. */
  query?: string | undefined;
}

/**
 * Decides which brands' knowledge a search may return. This is a content filter,
 * not authorization: no signal here grants account access or service eligibility.
 * Verified brands win; a weaker signal can only narrow within them.
 */
export function resolveKnowledgeBrands(signals: BrandSignals): { brands: string[]; source: KnowledgeBrandSource } {
  const verified = normalizeBrandList(signals.verified);
  const weaker: Array<[string[], KnowledgeBrandSource]> = [
    [normalizeBrandList(signals.host), 'host'],
    [normalizeBrandList([signals.argument]), 'argument'],
    [signals.query ? detectBrandsInText(signals.query) : [], 'query'],
  ];

  if (verified.length > 0) {
    for (const [candidate] of weaker) {
      const narrowed = candidate.filter((id) => verified.includes(id));
      if (narrowed.length > 0) return { brands: narrowed, source: 'verified' };
    }
    return { brands: verified, source: 'verified' };
  }

  for (const [candidate, source] of weaker) {
    if (candidate.length > 0) return { brands: candidate, source };
  }
  return { brands: [], source: 'none' };
}

/* -------------------------------------------------------------------------- */
/* Metadata                                                                   */
/* -------------------------------------------------------------------------- */

const toList = (value: unknown): string[] | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  if (Array.isArray(value)) return value.map(String).map((v) => v.trim()).filter(Boolean);
  return String(value)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
};

const toOptionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/**
 * Merges folder defaults with file frontmatter and validates the result. Every
 * required field must be present — a file without metadata is excluded rather
 * than guessed at, so nothing becomes customer-visible by accident.
 */
function resolveMetadata(fields: Record<string, unknown>): { meta?: KnowledgeMetadata; error?: string } {
  const rawBrands = toList(fields['brands'] ?? fields['brand']);
  if (!rawBrands || rawBrands.length === 0) return { error: 'missing brands' };

  let brands: string[];
  if (rawBrands.includes(KNOWLEDGE_ALL_BRANDS)) {
    if (rawBrands.length > 1) return { error: `"${KNOWLEDGE_ALL_BRANDS}" cannot be combined with specific brands` };
    brands = [KNOWLEDGE_ALL_BRANDS];
  } else {
    const unknown = rawBrands.filter((b) => !normalizeBrand(b));
    if (unknown.length > 0) return { error: `unknown brand(s): ${unknown.join(', ')}` };
    brands = normalizeBrandList(rawBrands);
  }

  const domain = knowledgeDomainSchema.safeParse(fields['domain']);
  if (!domain.success) return { error: `invalid or missing domain: ${String(fields['domain'])}` };
  const knowledgeType = knowledgeTypeSchema.safeParse(fields['knowledge_type']);
  if (!knowledgeType.success) return { error: `invalid or missing knowledge_type: ${String(fields['knowledge_type'])}` };
  const state = knowledgeStateSchema.safeParse(fields['state']);
  if (!state.success) return { error: `invalid or missing state: ${String(fields['state'])}` };
  const reviewStatus = knowledgeReviewStatusSchema.safeParse(fields['review_status']);
  if (!reviewStatus.success) return { error: `invalid or missing review_status: ${String(fields['review_status'])}` };

  const meta: KnowledgeMetadata = {
    brands,
    domain: domain.data,
    knowledgeType: knowledgeType.data,
    state: state.data,
    reviewStatus: reviewStatus.data,
    services: toList(fields['services']) ?? [],
    customerProfiles: toList(fields['customer_profiles']) ?? [],
    requestTypes: toList(fields['request_types']) ?? [],
  };
  const sourceDoc = toOptionalString(fields['source_doc']);
  const sourceSection = toOptionalString(fields['source_section']);
  const sourceUrl = toOptionalString(fields['source_url']);
  if (sourceDoc) meta.sourceDoc = sourceDoc;
  if (sourceSection) meta.sourceSection = sourceSection;
  if (sourceUrl) meta.sourceUrl = sourceUrl;
  return { meta };
}

async function readJsonIfPresent(path: string): Promise<Record<string, unknown> | undefined> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
  return JSON.parse(raw) as Record<string, unknown>;
}

/** `_corpus.json` defaults from the root down to the file's folder; nearer folders win. */
async function folderDefaults(
  dir: string,
  relativeFile: string,
  cache: Map<string, Record<string, unknown> | undefined>,
): Promise<Record<string, unknown>> {
  const segments = posix.dirname(relativeFile).split('/').filter((s) => s && s !== '.');
  let merged: Record<string, unknown> = {};
  for (let depth = 0; depth <= segments.length; depth++) {
    const folder = segments.slice(0, depth).join('/');
    if (!cache.has(folder)) cache.set(folder, await readJsonIfPresent(join(dir, folder, CORPUS_FILE)));
    merged = { ...merged, ...(cache.get(folder) ?? {}) };
  }
  return merged;
}

/** Uppercase files (README.md, SCHEMA.md, GOLDEN_QUESTIONS.md) document the corpus; they are not corpus. */
const isCorpusFile = (relativePath: string): boolean => {
  if (!relativePath.endsWith('.md')) return false;
  const parts = relativePath.split('/');
  if (parts.includes('_archived')) return false;
  return !/^[A-Z0-9_]+\.md$/.test(basename(relativePath));
};

const countBy = (target: Record<string, number>, key: string) => {
  target[key] = (target[key] ?? 0) + 1;
};

/**
 * Load every corpus `*.md` under the knowledge directory. Called once at boot.
 * Gates apply here, so demo, draft, and proposed-state content that is switched
 * off never enters the in-memory index at all.
 */
export async function loadKnowledge(options: KnowledgeLoadOptions = {}): Promise<KnowledgeLoadReport> {
  const dir = resolveKnowledgeDir(options.dir);
  const gates = {
    includeDemo: options.includeDemo ?? knowledgeGates.includeDemo,
    includeDraft: options.includeDraft ?? knowledgeGates.includeDraft,
    includeProposed: options.includeProposed ?? knowledgeGates.includeProposed,
  };

  const brandsRaw = await readFile(join(dir, BRANDS_FILE), 'utf8').catch(() => {
    throw new Error(`Knowledge directory ${dir} is missing ${BRANDS_FILE}`);
  });
  const registry = parseBrandRegistry(brandsRaw);
  brandRegistry = registry;

  const files = (await readdir(dir, { recursive: true }))
    .map((name) => name.replace(/\\/g, '/'))
    .filter(isCorpusFile)
    .sort();
  if (files.length === 0) {
    throw new Error(`No markdown files found in knowledge directory: ${dir}`);
  }

  const nextStats = emptyStats(gates);
  const warnings: string[] = [];
  const indexed: IndexedChunk[] = [];
  const defaultsCache = new Map<string, Record<string, unknown> | undefined>();

  for (const file of files) {
    const content = await readFile(join(dir, file), 'utf8');
    const chunks = parseMarkdownChunks(content, knowledgeFileSlug(file));
    if (chunks.length === 0) continue;

    const { data } = parseFrontmatter(content);
    const { meta, error } = resolveMetadata({ ...(await folderDefaults(dir, file, defaultsCache)), ...data });
    if (!meta) {
      warnings.push(`${file}: ${error} — excluded`);
      nextStats.excluded.invalid += chunks.length;
      continue;
    }
    if (meta.domain === 'demo' && !gates.includeDemo) {
      nextStats.excluded.demo += chunks.length;
      continue;
    }
    if (meta.state === 'proposed' && !gates.includeProposed) {
      nextStats.excluded.proposed += chunks.length;
      continue;
    }
    if (meta.reviewStatus === 'draft' && !gates.includeDraft) {
      nextStats.excluded.draft += chunks.length;
      continue;
    }

    for (const chunk of chunks) {
      indexed.push({
        chunk: {
          ...chunk,
          brands: meta.brands,
          domain: meta.domain,
          knowledgeType: meta.knowledgeType,
          ...(meta.sourceUrl ? { sourceUrl: meta.sourceUrl } : {}),
        },
        meta,
        file,
        corpus: corpusIdFromFile(file),
      });
      for (const brand of meta.brands) countBy(nextStats.byBrand, brand);
      countBy(nextStats.byDomain, meta.domain);
      countBy(nextStats.byKnowledgeType, meta.knowledgeType);
    }
  }

  if (indexed.length === 0) {
    throw new Error(`Knowledge directory ${dir} has markdown files but no eligible ### chunks were loaded`);
  }

  nextStats.entries = indexed.length;
  corpus = indexed;
  stats = nextStats;
  return { stats: nextStats, warnings };
}

/* -------------------------------------------------------------------------- */
/* Search                                                                     */
/* -------------------------------------------------------------------------- */

export interface KnowledgeSearchOptions {
  topK?: number;
  /** Canonical brand ids from `resolveKnowledgeBrands`; empty means unknown. */
  brands?: string[];
  brandSource?: KnowledgeBrandSource;
  /** Defaults to `customer` so internal guidance is never returned by accident. */
  knowledgeType?: KnowledgeType;
  /**
   * Defaults to `support` so onboarding how-tos do not mix into general support
   * answers. Pass `onboarding` (or leave unset for an Onboarding Specialist) to
   * retrieve that domain. Pass `all` only for intentional cross-domain search.
   */
  domain?: KnowledgeDomain | 'all';
  /**
   * When non-empty, only these corpus folders are searchable. Brand filters
   * still apply inside that set. Omit to search every loaded corpus.
   */
  corpora?: string[];
}

/** Corpus folder for a knowledge file, used by a product's `knowledgeCorpora` allowlist. */
function corpusIdFromFile(file: string): string {
  const normalized = file.replace(/\\/g, '/');
  const slash = normalized.indexOf('/');
  return slash === -1 ? '' : normalized.slice(0, slash);
}

const isUniversal = (item: IndexedChunk): boolean => item.meta.brands.includes(KNOWLEDGE_ALL_BRANDS);

/**
 * Once results are filtered to a brand, its name in the query only boosts
 * articles that happen to repeat the brand name, so it is dropped before ranking.
 */
function withoutBrandMentions(query: string, brands: string[]): string {
  let padded = ` ${normalizeAlias(query)} `;
  const aliases = brandRegistry
    .filter((b) => brands.includes(b.id))
    .flatMap((b) => b.queryAliases)
    .sort((a, b) => b.length - a.length);
  for (const alias of aliases) padded = padded.replaceAll(` ${alias} `, ' ');
  const stripped = padded.trim();
  return tokenize(stripped).length > 0 ? stripped : query;
}

/**
 * Search the in-memory corpus. With a known brand, returns that brand's entries
 * plus universal ones. With no brand, returns only the universal entries among
 * the top matches and flags `brandClarificationRequired` when brand-specific
 * entries were withheld — brand-specific content is never returned without a brand.
 */
export function searchKnowledge(query: string, options: KnowledgeSearchOptions = {}): SearchKnowledgeResult {
  const topK = options.topK ?? 5;
  const knowledgeType = options.knowledgeType ?? 'customer';
  const brands = options.brands ?? [];
  const domain = options.domain ?? 'support';
  const corpora = (options.corpora ?? []).map((id) => id.trim()).filter(Boolean);

  const eligible = corpus.filter(
    (item) =>
      (corpora.length === 0 || corpora.includes(item.corpus)) &&
      item.meta.knowledgeType === knowledgeType &&
      (domain === 'all' || item.meta.domain === domain),
  );
  const brandContext = { brands, source: options.brandSource ?? (brands.length > 0 ? 'argument' : 'none') } as const;

  if (brands.length > 0) {
    const pool = eligible.filter((item) => isUniversal(item) || item.meta.brands.some((b) => brands.includes(b)));
    return {
      chunks: rankChunks(withoutBrandMentions(query, brands), pool, topK, { preferBrandSpecific: true }).map(
        ({ chunk }) => chunk,
      ),
      brandContext,
    };
  }

  // Same ranking as a brand-blind search, minus the brand-specific hits. Weaker
  // universal matches are not promoted to fill the gap — they would crowd out
  // the clarifying question with off-topic content.
  const ranked = rankChunks(query, eligible, topK);
  const chunks = ranked.filter(isUniversal).map(({ chunk }) => chunk);
  const withheld = ranked.filter((item) => !isUniversal(item));
  if (withheld.length === 0) return { chunks, brandContext };

  const candidateIds = [...new Set(withheld.flatMap((item) => item.meta.brands))];
  return {
    chunks,
    brandContext,
    brandClarificationRequired: true,
    candidateBrands: candidateIds.map(brandDisplayName),
  };
}

export function knowledgeEntryCount(): number {
  return corpus.length;
}

export function knowledgeStats(): KnowledgeStats {
  return stats;
}
