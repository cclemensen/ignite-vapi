#!/usr/bin/env node
/**
 * Sync Rallio Help Center articles → knowledge/rallio-help/.
 *
 * Token split (do not mix):
 * - INTERCOM_ARTICLES_TOKEN — production (or read-only) workspace; used ONLY here to
 *   GET /articles. Never loaded by the Gateway; never used for conversations.
 * - INTERCOM_ACCESS_TOKEN — Rallio [TEST] POC handoff; Gateway escalation only.
 *   This script deliberately does NOT fall back to INTERCOM_ACCESS_TOKEN.
 *
 * If INTERCOM_ARTICLES_TOKEN is unset or returns no ralliohelpcenter articles, sync
 * falls back to the public Help Center JSON endpoints (no token).
 *
 * @see knowledge/rallio-help/README.md
 */
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createTurndown,
  htmlToMarkdown,
  lastmodNewer,
  loadManifest,
  normalizeForChunker,
  parseArgs,
  sha256,
  sleep,
  slugFromUrlPath,
} from './lib/help-sync.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');
const OUT_DIR = join(REPO_ROOT, 'knowledge/rallio-help');
const ARCHIVE_DIR = join(OUT_DIR, '_archived');
const MANIFEST_PATH = join(OUT_DIR, '.sync-manifest.json');

const HELP_CENTER_ID = 'ralliohelpcenter';
const PUBLIC_BASE = `https://intercom.help/${HELP_CENTER_ID}/en`;
const USER_AGENT = 'Ignite-Vapi-Rallio-Help-Sync/1.0 (+https://github.com/cclemensen/ignite-vapi)';
const FETCH_DELAY_MS = Number(process.env.RALLIO_HELP_SYNC_DELAY_MS ?? 250);
const INTERCOM_API_BASE = process.env.INTERCOM_API_BASE_URL ?? 'https://api.intercom.io';
const INTERCOM_VERSION = process.env.INTERCOM_API_VERSION ?? '2.11';

function loadDotEnv() {
  try {
    const raw = readFileSync(join(REPO_ROOT, '.env'), 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const value = trimmed.slice(eq + 1).trim();
      if (!(key in process.env)) process.env[key] = value;
    }
  } catch {
    /* optional */
  }
}

/** Articles sync only — never the Gateway handoff token. */
function articlesToken() {
  return process.env.INTERCOM_ARTICLES_TOKEN?.trim() || '';
}

async function fileExists(path) {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
}

async function fetchText(url, { headers = {}, attempts = 3 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    if (i > 0) await sleep(800 * i);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, ...headers },
      });
      if (res.status >= 500 && i < attempts - 1) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return { res, text: await res.text() };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error(`Failed to fetch ${url}`);
}

async function fetchJson(url, headers = {}) {
  const { text } = await fetchText(url, {
    headers: { Accept: 'application/json', ...headers },
  });
  return JSON.parse(text);
}

/** Convert Intercom educate article blocks → markdown (when `markdown` is null). */
export function blocksToMarkdown(blocks, turndown) {
  const parts = [];
  for (const block of blocks ?? []) {
    const type = block?.type;
    if (!type || type === 'horizontalRule') continue;
    if (type === 'subheading' && typeof block.text === 'string') {
      const heading = block.text.replace(/<[^>]+>/g, '').trim();
      if (heading) parts.push(`### ${heading}`);
      continue;
    }
    if (type === 'paragraph' && typeof block.text === 'string') {
      const raw = block.text.trim();
      if (!raw || raw === '<br>' || raw === '<br/>' || raw === '<br />​') continue;
      if (/^[\s\u200b​]*$/.test(raw.replace(/<br\s*\/?>/gi, ''))) continue;
      parts.push(htmlToMarkdown(turndown, `<p>${raw}</p>`));
      continue;
    }
    if ((type === 'unorderedNestedList' || type === 'orderedNestedList') && typeof block.text === 'string') {
      parts.push(block.text.trim());
      continue;
    }
    if (type === 'image' && block.url) {
      const alt = (block.alt || block.text || 'Image').replace(/[[\]]/g, '');
      parts.push(`![${alt}](${block.url})`);
      continue;
    }
    if (type === 'video' && block.provider === 'youtube' && block.id) {
      parts.push(`[Watch video on YouTube](https://www.youtube.com/watch?v=${block.id})`);
      continue;
    }
    if (typeof block.text === 'string' && block.text.trim()) {
      parts.push(htmlToMarkdown(turndown, `<div>${block.text}</div>`));
    }
  }
  return parts.filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Intercom attachment links carry a signature that expires within a day or two.
 * Keep the permanent part (`/i/o/<id>/…`); the Gateway fetches a fresh link
 * from the public article when an answer shows the screenshot.
 */
export function stableImageLinks(markdown) {
  return markdown
    .replace(/!\[\]\(/g, '![Screenshot](')
    .replace(/(!\[[^\]]*\]\(https:\/\/[^\s)/]*(?:intercom-attachments|intercomcdn\.com)[^\s)?]*)\?[^\s)]*\)/g, '$1)');
}

function buildArticleMarkdown({
  turndown,
  title,
  category,
  bodyMarkdown,
  sourceUrl,
  lastmod,
  articleId,
  extraFrontmatter = {},
}) {
  const syncedAt = new Date().toISOString();
  const mdBody = normalizeForChunker(stableImageLinks(bodyMarkdown), title, category);
  const frontLines = [
    `source_url: ${JSON.stringify(sourceUrl)}`,
    `lastmod: ${JSON.stringify(lastmod || '')}`,
    `synced_at: ${JSON.stringify(syncedAt)}`,
    `title: ${JSON.stringify(title)}`,
    `category: ${JSON.stringify(category)}`,
    `article_id: ${JSON.stringify(String(articleId))}`,
    ...Object.entries(extraFrontmatter).map(([k, v]) => `${k}: ${JSON.stringify(v)}`),
  ];
  return `---
${frontLines.join('\n')}
---

# ${title}

${mdBody}
`;
}

/**
 * @returns {Promise<{ url: string, slug: string, lastmod: string, title: string, category: string, articleId: string, bodyMarkdown: string }[] | null>}
 */
async function listViaIntercomApi(token, turndown) {
  if (!token) return null;

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
    'Intercom-Version': INTERCOM_VERSION,
  };

  /** @type {any[]} */
  const all = [];
  let page = 1;
  let totalPages = 1;
  while (page <= totalPages) {
    const data = await fetchJson(`${INTERCOM_API_BASE}/articles?per_page=50&page=${page}`, headers);
    if (data.type === 'error.list') {
      throw new Error(`Intercom Articles API error: ${JSON.stringify(data.errors ?? data)}`);
    }
    all.push(...(data.data ?? []));
    totalPages = data.pages?.total_pages ?? page;
    page += 1;
    if (page > 100) break;
  }

  const collectionNames = new Map();
  try {
    const cols = await fetchJson(`${INTERCOM_API_BASE}/help_center/collections?per_page=50`, headers);
    for (const col of cols.data ?? []) {
      if (col.id != null) collectionNames.set(String(col.id), col.name || col.title || String(col.id));
    }
  } catch {
    /* optional */
  }

  const published = all.filter((article) => {
    if (article.state !== 'published') return false;
    const url = String(article.url ?? '');
    if (!url.includes(HELP_CENTER_ID)) return false;
    const audience = article.help_center_audience;
    if (audience && audience === 'restricted') return false;
    return true;
  });

  if (published.length === 0) return null;

  return published.map((article) => {
    const url = String(article.url).replace(/\/+$/, '');
    const slug = slugFromUrlPath(url) ?? `article-${article.id}`;
    const parentId = Array.isArray(article.parent_ids) ? article.parent_ids[0] : undefined;
    const category =
      (parentId != null ? collectionNames.get(String(parentId)) : undefined) || 'Rallio Help Center';
    const bodyMarkdown =
      (typeof article.body_markdown === 'string' && article.body_markdown.trim()) ||
      (typeof article.body === 'string' && article.body.trim()
        ? htmlToMarkdown(turndown, article.body)
        : '');
    const lastmod =
      typeof article.updated_at === 'number'
        ? new Date(article.updated_at * 1000).toISOString()
        : '';
    return {
      url,
      slug,
      lastmod,
      title: article.title || slug,
      category,
      articleId: String(article.id),
      bodyMarkdown,
    };
  });
}

async function listViaPublicHelpCenter(turndown) {
  const { text: homeHtml } = await fetchText(`${PUBLIC_BASE}/`);
  const collectionPaths = [
    ...new Set(
      [...homeHtml.matchAll(/\/collections\/(\d+-[a-z0-9-]+)/gi)].map((m) => m[1].toLowerCase()),
    ),
  ];
  if (collectionPaths.length === 0) {
    throw new Error('No collections found on Rallio Help Center home page');
  }

  /** @type {{ url: string, slug: string, lastmod: string, title: string, category: string, articleId: string, bodyMarkdown: string }[]} */
  const entries = [];

  for (const path of collectionPaths) {
    await sleep(FETCH_DELAY_MS);
    const collection = await fetchJson(`${PUBLIC_BASE}/collections/${path}.json`);
    const category = collection.name || path;
    for (const summary of collection.articleSummaries ?? []) {
      const url = String(summary.url || '').replace(/\/+$/, '');
      if (!url.includes(`/${HELP_CENTER_ID}/`)) continue;
      const slug = slugFromUrlPath(url);
      if (!slug) continue;

      await sleep(FETCH_DELAY_MS);
      let article;
      try {
        article = await fetchJson(`${url}.json`);
      } catch (err) {
        console.error(`Failed article ${url}:`, err);
        continue;
      }

      const bodyMarkdown =
        (typeof article.markdown === 'string' && article.markdown.trim()) ||
        blocksToMarkdown(article.blocks, turndown);
      if (!bodyMarkdown) {
        console.error(`Empty body for ${url}`);
        continue;
      }

      entries.push({
        url,
        slug,
        lastmod: article.lastUpdatedDate || summary.lastUpdatedDate || '',
        title: article.title || summary.title || slug,
        category,
        articleId: String(article.articleId || article.id || slug),
        bodyMarkdown,
      });
    }
  }

  return entries;
}

async function main() {
  loadDotEnv();
  const { dryRun, fullSync } = parseArgs(process.argv);
  const turndown = createTurndown({ keepImages: true });

  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(ARCHIVE_DIR, { recursive: true });

  let source = 'intercom-api';
  let entries = await listViaIntercomApi(articlesToken(), turndown);
  if (!entries) {
    source = 'public-help-center';
    console.log(
      articlesToken()
        ? 'INTERCOM_ARTICLES_TOKEN returned no published ralliohelpcenter articles. Falling back to public Help Center JSON.'
        : 'INTERCOM_ARTICLES_TOKEN unset (Gateway INTERCOM_ACCESS_TOKEN is not used for sync). Falling back to public Help Center JSON.',
    );
    entries = await listViaPublicHelpCenter(turndown);
  }

  const manifest = await loadManifest(MANIFEST_PATH);
  const stats = { added: 0, updated: 0, unchanged: 0, archived: 0, errors: [], source };
  const liveUrls = new Set(entries.map((e) => e.url));

  for (const entry of entries) {
    const outPath = join(OUT_DIR, `${entry.slug}.md`);
    const prev = manifest.articles[entry.url];
    const needsWrite =
      fullSync || !prev || lastmodNewer(entry.lastmod, prev.lastmod) || !(await fileExists(outPath));

    if (!needsWrite) {
      stats.unchanged += 1;
      continue;
    }

    if (!entry.bodyMarkdown?.trim()) {
      stats.errors.push({ url: entry.url, error: 'empty body' });
      continue;
    }

    const content = buildArticleMarkdown({
      turndown,
      title: entry.title,
      category: entry.category,
      bodyMarkdown: entry.bodyMarkdown,
      sourceUrl: entry.url,
      lastmod: entry.lastmod,
      articleId: entry.articleId,
    });

    if (!content.includes('### ')) {
      stats.errors.push({ url: entry.url, error: 'Markdown missing ### chunks after normalize' });
      continue;
    }

    const hash = sha256(content);
    if (prev?.sha256 === hash) {
      manifest.articles[entry.url] = { ...prev, lastmod: entry.lastmod, slug: entry.slug };
      stats.unchanged += 1;
      continue;
    }

    if (!dryRun) {
      await writeFile(outPath, content, 'utf8');
    }
    manifest.articles[entry.url] = {
      slug: entry.slug,
      lastmod: entry.lastmod,
      sha256: hash,
      title: entry.title,
      articleId: entry.articleId,
      syncedAt: new Date().toISOString(),
    };
    if (prev) stats.updated += 1;
    else stats.added += 1;
  }

  for (const [url, meta] of Object.entries(manifest.articles)) {
    if (liveUrls.has(url)) continue;
    const slug = meta.slug ?? slugFromUrlPath(url);
    if (!slug) continue;
    const livePath = join(OUT_DIR, `${slug}.md`);
    const archivePath = join(ARCHIVE_DIR, `${slug}.md`);
    if (await fileExists(livePath)) {
      if (!dryRun) await rename(livePath, archivePath);
      delete manifest.articles[url];
      stats.archived += 1;
    }
  }

  manifest.syncedAt = new Date().toISOString();
  manifest.source = source;
  if (!dryRun) {
    await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  console.log(JSON.stringify({ ...stats, total: entries.length, dryRun }, null, 2));
  if (stats.errors.length > 0 && stats.added + stats.updated + stats.unchanged === 0) {
    process.exitCode = 1;
  } else if (stats.errors.length > 0) {
    console.error('Some articles failed:', stats.errors);
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
