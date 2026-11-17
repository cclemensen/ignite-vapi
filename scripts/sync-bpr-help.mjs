#!/usr/bin/env node
/**
 * Sync Best Pick Reports business help from sitemap → repo markdown.
 * @see knowledge/best-pick-reports/README.md
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import { parseArgs, parseSitemapUrls, runHelpSync } from './lib/help-sync.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');
const OUT_DIR = join(REPO_ROOT, 'knowledge/best-pick-reports');
const ARCHIVE_DIR = join(OUT_DIR, '_archived');
const MANIFEST_PATH = join(OUT_DIR, '.sync-manifest.json');
const SITEMAP_URL = 'https://www.bestpickreports.com/sitemaps/help.xml';
const USER_AGENT = 'Ignite-Vapi-BPR-Sync/1.0 (+https://github.com/cclemensen/ignite-vapi)';
const FETCH_DELAY_MS = Number(process.env.BPR_SYNC_DELAY_MS ?? 400);
const DEFAULT_CATEGORY = 'Best Pick Reports — Business';

function extractArticle(html, pageUrl) {
  const $ = cheerio.load(html);
  const title =
    $('main h1').first().text().replace(/\s+/g, ' ').trim() ||
    $('h1').first().text().replace(/\s+/g, ' ').trim();
  if (!title) throw new Error(`No title on ${pageUrl}`);

  const $prose = $('main article.prose').first();
  if (!$prose.length) throw new Error(`No main article.prose on ${pageUrl}`);

  const $content = $prose.clone();
  $content.find('img').each((_, el) => {
    const $img = $(el);
    const alt = ($img.attr('alt') || '').trim();
    if (!alt) $img.remove();
  });
  $content.find('a[href^="/help"]').parent('p').remove();

  const bodyHtml = $content.html()?.trim() ?? '';
  if (!bodyHtml) throw new Error(`Empty article body on ${pageUrl}`);

  const breadcrumb = $('nav[aria-label="Breadcrumb"] a, ol li a')
    .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
    .get()
    .filter(Boolean);
  const category = breadcrumb[breadcrumb.length - 1] || DEFAULT_CATEGORY;

  return { title, category, bodyHtml };
}

const { dryRun, fullSync } = parseArgs(process.argv);

runHelpSync({
  sitemapUrl: SITEMAP_URL,
  userAgent: USER_AGENT,
  outDir: OUT_DIR,
  manifestPath: MANIFEST_PATH,
  archiveDir: ARCHIVE_DIR,
  fetchDelayMs: FETCH_DELAY_MS,
  dryRun,
  fullSync,
  extraFrontmatter: { brand: 'Best Pick Reports' },
  parseSitemap: (xml) => parseSitemapUrls(xml, (loc) => loc.includes('/help/business/')),
  extractArticle,
}).catch((err) => {
  console.error(err);
  process.exit(1);
});