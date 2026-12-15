/**
 * Shared HTML → markdown sync for public help centers (FSR, BPR, …).
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import TurndownService from 'turndown';

/**
 * @param {{ keepImages?: boolean }} [options] `keepImages` keeps images that have
 * no alt text (most help-center screenshots) as `![Screenshot](src)`.
 */
export function createTurndown({ keepImages = false } = {}) {
  const turndown = new TurndownService({
    headingStyle: 'atx',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
  });
  turndown.remove(['script', 'style', 'noscript']);
  turndown.addRule('stripEmptyImages', {
    filter: (node) =>
      node.nodeName === 'IMG' && !(node.getAttribute('alt') || '').trim(),
    replacement: (_content, node) => {
      const src = keepImages ? (node.getAttribute('src') || '').trim() : '';
      return src ? `![Screenshot](${src})` : '';
    },
  });
  return turndown;
}

export function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function sha256(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function slugFromUrlPath(url, { excludeSlugs = [] } = {}) {
  const path = new URL(url).pathname.replace(/\/+$/, '');
  const parts = path.split('/').filter(Boolean);
  const slug = parts[parts.length - 1];
  if (!slug || excludeSlugs.includes(slug)) return null;
  return slug;
}

/**
 * @param {string} xml
 * @param {(loc: string) => boolean} urlFilter
 */
export function parseSitemapUrls(xml, urlFilter) {
  /** @type {{ url: string, lastmod: string, slug: string }[]} */
  const entries = [];
  const urlBlocks = xml.matchAll(/<url>([\s\S]*?)<\/url>/g);
  for (const [, block] of urlBlocks) {
    const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1]?.trim();
    const lastmod = block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1]?.trim() ?? '';
    if (!loc || !urlFilter(loc)) continue;
    const url = loc.replace(/\/+$/, '/');
    const slug = slugFromUrlPath(url);
    if (!slug) continue;
    entries.push({ url, lastmod, slug });
  }
  return entries;
}

export function lastmodNewer(a, b) {
  if (!b) return true;
  if (!a) return false;
  return Date.parse(a) > Date.parse(b);
}

/**
 * Gateway chunks at `###` under one `##` category. Demote page `##` → `###`, fold preamble into Overview.
 */
export function normalizeForChunker(markdown, title, category) {
  let body = markdown
    .replace(/^#\s+.+$/m, '')
    .replace(/^\s+|\s+$/g, '');

  body = body
    .split('\n')
    .map((l) => (l.startsWith('## ') && !l.startsWith('### ') ? `### ${l.slice(3)}` : l))
    .join('\n');
  body = body.replace(/^### \[([^\]]+)\]\([^)]+\)\s*$/gm, '### $1');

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

/** Cloudflare email obfuscation: first byte is the XOR key for the rest. */
export function decodeCfEmail(hex) {
  const key = parseInt(hex.slice(0, 2), 16);
  let out = '';
  for (let i = 2; i + 1 < hex.length; i += 2) {
    out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
  }
  return out;
}

const CF_PROTECTED_HREF = /(?:https?:\/\/[^"'\s]*)?\/cdn-cgi\/l\/email-protection/;

/**
 * Restore addresses Cloudflare hides from scrapers (`[email protected]`), so the
 * agent can quote real support emails. Links with no recoverable address become plain text.
 */
export function decodeCloudflareEmails(html) {
  return html
    .replace(/<(\w+)\b[^>]*\bdata-cfemail="([0-9a-fA-F]+)"[^>]*>[\s\S]*?<\/\1>/g, (_, tag, hex) => {
      const email = decodeCfEmail(hex);
      return tag.toLowerCase() === 'a' ? `<a href="mailto:${email}">${email}</a>` : email;
    })
    .replace(
      new RegExp(`href="${CF_PROTECTED_HREF.source}#([0-9a-fA-F]+)"`, 'g'),
      (_, hex) => `href="mailto:${decodeCfEmail(hex)}"`,
    )
    .replace(
      new RegExp(`<a\\b[^>]*href="${CF_PROTECTED_HREF.source}"[^>]*>([\\s\\S]*?)<\\/a>`, 'g'),
      (_, inner) => {
        const text = inner.replace(/<[^>]+>/g, '').trim();
        return /^[^\s@]+@[^\s@]+$/.test(text) ? `<a href="mailto:${text}">${text}</a>` : inner;
      },
    )
    // Some source pages publish the placeholder text itself, with no address to recover.
    .replace(/\[?email(?:&#160;|&nbsp;|\s)+protected\]?/gi, 'the support email address');
}

export function htmlToMarkdown(turndown, bodyHtml) {
  return turndown.turndown(decodeCloudflareEmails(bodyHtml)).replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * @param {Record<string, string>} [extraFrontmatter]
 */
function buildMarkdown({
  turndown,
  title,
  category,
  bodyHtml,
  sourceUrl,
  lastmod,
  extraFrontmatter = {},
}) {
  const syncedAt = new Date().toISOString();
  const mdBody = normalizeForChunker(htmlToMarkdown(turndown, bodyHtml), title, category);
  const frontLines = [
    `source_url: ${JSON.stringify(sourceUrl)}`,
    `lastmod: ${JSON.stringify(lastmod)}`,
    `synced_at: ${JSON.stringify(syncedAt)}`,
    `title: ${JSON.stringify(title)}`,
    `category: ${JSON.stringify(category)}`,
    ...Object.entries(extraFrontmatter).map(([k, v]) => `${k}: ${JSON.stringify(v)}`),
  ];
  return `---
${frontLines.join('\n')}
---

# ${title}

${mdBody}
`;
}

export async function loadManifest(manifestPath) {
  try {
    const raw = await readFile(manifestPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return { version: 1, articles: {} };
  }
}

async function fetchHtml(url, userAgent, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    if (i > 0) await sleep(800 * i);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': userAgent } });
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

/**
 * @typedef {object} HelpSyncConfig
 * @property {string} sitemapUrl
 * @property {string} userAgent
 * @property {string} outDir
 * @property {string} manifestPath
 * @property {string} archiveDir
 * @property {number} fetchDelayMs
 * @property {(xml: string) => { url: string, lastmod: string, slug: string }[]} parseSitemap
 * @property {(html: string, pageUrl: string) => { title: string, category: string, bodyHtml: string }} extractArticle
 * @property {Record<string, string>} [extraFrontmatter]
 * @property {boolean} [dryRun]
 * @property {boolean} [fullSync]
 */

/**
 * @param {HelpSyncConfig} config
 */
export async function runHelpSync(config) {
  const turndown = createTurndown();
  const {
    sitemapUrl,
    userAgent,
    outDir,
    manifestPath,
    archiveDir,
    fetchDelayMs,
    parseSitemap,
    extractArticle,
    extraFrontmatter = {},
    dryRun = false,
    fullSync = false,
  } = config;

  await mkdir(outDir, { recursive: true });
  await mkdir(archiveDir, { recursive: true });

  const sitemapRes = await fetch(sitemapUrl, { headers: { 'User-Agent': userAgent } });
  if (!sitemapRes.ok) throw new Error(`Sitemap fetch failed: ${sitemapRes.status}`);
  const entries = parseSitemap(await sitemapRes.text());
  const manifest = await loadManifest(manifestPath);

  const stats = { added: 0, updated: 0, unchanged: 0, archived: 0, errors: [] };
  const sitemapUrls = new Set(entries.map((e) => e.url));

  for (const entry of entries) {
    const outPath = join(outDir, `${entry.slug}.md`);
    const prev = manifest.articles[entry.url];
    const needsFetch =
      fullSync || !prev || lastmodNewer(entry.lastmod, prev.lastmod) || !(await fileExists(outPath));

    if (!needsFetch) {
      stats.unchanged += 1;
      continue;
    }

    await sleep(fetchDelayMs);
    let html;
    try {
      html = await fetchHtml(entry.url, userAgent);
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
      turndown,
      ...article,
      sourceUrl: entry.url,
      lastmod: entry.lastmod,
      extraFrontmatter,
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
    const slug = meta.slug ?? slugFromUrlPath(url);
    if (!slug) continue;
    const livePath = join(outDir, `${slug}.md`);
    const archivePath = join(archiveDir, `${slug}.md`);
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
    await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  console.log(JSON.stringify({ ...stats, total: entries.length }, null, 2));
  if (stats.errors.length > 0 && stats.added + stats.updated + stats.unchanged === 0) {
    process.exitCode = 1;
  } else if (stats.errors.length > 0) {
    console.error('Some URLs failed (corpus still updated for others):', stats.errors);
  }
}

export function parseArgs(argv) {
  return {
    dryRun: argv.includes('--dry-run'),
    fullSync: argv.includes('--full'),
  };
}