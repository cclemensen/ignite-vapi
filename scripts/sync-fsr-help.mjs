#!/usr/bin/env node
/**
 * Sync Five Star Rated business help articles from WordPress sitemap → repo markdown.
 * @see knowledge/five-star-rated/README.md
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import TurndownService from 'turndown';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');
const OUT_DIR = join(REPO_ROOT, 'knowledge/five-star-rated');
const ARCHIVE_DIR = join(OUT_DIR, '_archived');
const MANIFEST_PATH = join(OUT_DIR, '.sync-manifest.json');
const SITEMAP_URL = 'https://help.fivestarrated.com/bpr_business-sitemap.xml';
const USER_AGENT = 'Ignite-Vapi-FSR-Sync/1.0 (+https://github.com/cclemensen/ignite-vapi)';
const FETCH_DELAY_MS = Number(process.env.FSR_SYNC_DELAY_MS ?? 400);

const turndown = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
});
turndown.remove(['script', 'style', 'noscript']);
turndown.addRule('stripEmptyImages', {
  filter: (node) =>
    node.nodeName === 'IMG' && !(node.getAttribute('alt') || '').trim(),
  replacement: () => '',
});

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function slugFromUrl(url) {
  const path = new URL(url).pathname.replace(/\/+$/, '');
  const parts = path.split('/').filter(Boolean);
  const slug = parts[parts.length - 1];
  if (!slug || slug === 'business') return null;
  return slug;
}

function parseSitemap(xml) {
  /** @type {{ url: string, lastmod: string, slug: string }[]} */
  const entries = [];
  const urlBlocks = xml.matchAll(/<url>([\s\S]*?)<\/url>/g);
  for (const [, block] of urlBlocks) {
    const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1]?.trim();
    const lastmod = block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]?.trim() ?? '';
    if (!loc || !loc.includes('/business/')) continue;
    const slug = slugFromUrl(loc);
    if (!slug) continue;
    entries.push({ url: loc.replace(/\/+$/, '/') , lastmod, slug });
  }
  return entries;
}

function lastmodNewer(a, b) {
  if (!b) return true;
  if (!a) return false;
  return Date.parse(a) > Date.parse(b);
}

function extractArticle(html, pageUrl) {
  const $ = cheerio.load(html);
  const $article = $('article.bpr_business, article.type-bpr_business').first();
  if (!$article.length) {
    throw new Error(`No article element on ${pageUrl}`);
  }
  const title = $article.find('h1.post-title').first().text().replace(/\s+/g, ' ').trim();
  const breadcrumbLinks = $article
    .find('.breadcrumbs a')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get();
  const $content = $article.find('.entry-content').first().clone();
  $content.find('img').each((_, el) => {
    const $img = $(el);
    const alt = ($img.attr('alt') || '').trim();
    if (!alt) $img.remove();
  });
  const category =
    breadcrumbLinks[breadcrumbLinks.length - 1] || 'Five Star Rated — Business';
  const bodyHtml = $content.html()?.trim() ?? '';
  if (!bodyHtml) throw new Error(`Empty entry-content on ${pageUrl}`);
  return { title, category, bodyHtml };
}

function htmlToMarkdown(bodyHtml) {
  return turndown.turndown(bodyHtml).replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Gateway chunks at `###` under one `##` category. Demote page `##` → `###`, fold preamble into Overview.
 */
function normalizeForChunker(markdown, title, category) {
  let body = markdown
    .replace(/^#\s+.+$/m, '')
    .replace(/^\s+|\s+$/g, '');

  body = body
    .split('\n')
    .map((l) => (l.startsWith('## ') && !l.startsWith('### ') ? `### ${l.slice(3)}` : l))
    .join('\n');

  const firstSection = body.search(/^### /m);
  if (firstSection === -1) {
    body = `### ${title}\n\n${body}`;
  } else if (firstSection > 0) {
    const leading = body.slice(0, firstSection).trim();
    const rest = body.slice(firstSection);
    body = leading ? `### Overview\n\n${leading}\n\n${rest}` : rest;
  }

  return `## ${category}\n\n${body}`.trim();
}

function buildMarkdown({ title, category, bodyHtml, sourceUrl, lastmod }) {
  const syncedAt = new Date().toISOString();
  const mdBody = normalizeForChunker(htmlToMarkdown(bodyHtml), title, category);
  return `---
source_url: ${JSON.stringify(sourceUrl)}
lastmod: ${JSON.stringify(lastmod)}
synced_at: ${JSON.stringify(syncedAt)}
title: ${JSON.stringify(title)}
category: ${JSON.stringify(category)}
---

# ${title}

${mdBody}
`;
}

async function loadManifest() {
  try {
    const raw = await readFile(MANIFEST_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { version: 1, articles: {} };
  }
}

async function fetchHtml(url, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    if (i > 0) await sleep(800 * i);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
      if (res.status >= 500 && i < attempts - 1) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error(`Failed to fetch ${url}`);
}

async function fileExists(path) {
  try {
    await readFile(path);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const fullSync = process.argv.includes('--full');
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(ARCHIVE_DIR, { recursive: true });

  const sitemapRes = await fetch(SITEMAP_URL, { headers: { 'User-Agent': USER_AGENT } });
  if (!sitemapRes.ok) throw new Error(`Sitemap fetch failed: ${sitemapRes.status}`);
  const sitemapXml = await sitemapRes.text();
  const entries = parseSitemap(sitemapXml);
  const manifest = await loadManifest();

  const stats = { added: 0, updated: 0, unchanged: 0, archived: 0, errors: [] };
  const sitemapUrls = new Set(entries.map((e) => e.url));

  for (const entry of entries) {
    const outPath = join(OUT_DIR, `${entry.slug}.md`);
    const prev = manifest.articles[entry.url];
    const needsFetch =
      fullSync ||
      !prev ||
      lastmodNewer(entry.lastmod, prev.lastmod) ||
      !(await fileExists(outPath));

    if (!needsFetch) {
      stats.unchanged += 1;
      continue;
    }

    await sleep(FETCH_DELAY_MS);
    let html;
    try {
      html = await fetchHtml(entry.url);
    } catch (err) {
      stats.errors.push({ url: entry.url, error: String(err) });
      continue;
    }

    let article;
    try {
      article = extractArticle(html, entry.url);
    } catch (err) {
      stats.errors.push({ url: entry.url, error: String(err) });
      continue;
    }

    const content = buildMarkdown({
      ...article,
      sourceUrl: entry.url,
      lastmod: entry.lastmod,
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
      title: article.title,
      syncedAt: new Date().toISOString(),
    };
    if (prev) stats.updated += 1;
    else stats.added += 1;
  }

  for (const [url, meta] of Object.entries(manifest.articles)) {
    if (sitemapUrls.has(url)) continue;
    const slug = meta.slug ?? slugFromUrl(url);
    if (!slug) continue;
    const livePath = join(OUT_DIR, `${slug}.md`);
    const archivePath = join(ARCHIVE_DIR, `${slug}.md`);
    if (await fileExists(livePath)) {
      if (!dryRun) {
        await rename(livePath, archivePath);
      }
      delete manifest.articles[url];
      stats.archived += 1;
    }
  }

  manifest.syncedAt = new Date().toISOString();
  if (!dryRun) {
    await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  console.log(JSON.stringify({ ...stats, total: entries.length }, null, 2));
  if (stats.errors.length > 0 && stats.added + stats.updated + stats.unchanged === 0) {
    process.exitCode = 1;
  } else if (stats.errors.length > 0) {
    console.error('Some URLs failed (corpus still updated for others):', stats.errors);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});