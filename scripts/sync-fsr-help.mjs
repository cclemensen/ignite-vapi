#!/usr/bin/env node
/**
 * Sync Five Star Rated business help articles from WordPress sitemap → repo markdown.
 * @see knowledge/five-star-rated/README.md
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';
import { parseArgs, parseSitemapUrls, runHelpSync } from './lib/help-sync.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, '..');
const OUT_DIR = join(REPO_ROOT, 'knowledge/five-star-rated');
const ARCHIVE_DIR = join(OUT_DIR, '_archived');
const MANIFEST_PATH = join(OUT_DIR, '.sync-manifest.json');
const SITEMAP_URL = 'https://help.fivestarrated.com/bpr_business-sitemap.xml';
const USER_AGENT = 'Ignite-Vapi-FSR-Sync/1.0 (+https://github.com/cclemensen/ignite-vapi)';
const FETCH_DELAY_MS = Number(process.env.FSR_SYNC_DELAY_MS ?? 400);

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
  const category = breadcrumbLinks[breadcrumbLinks.length - 1] || 'Five Star Rated — Business';
  const bodyHtml = $content.html()?.trim() ?? '';
  if (!bodyHtml) throw new Error(`Empty entry-content on ${pageUrl}`);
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
  extraFrontmatter: { brand: 'Five Star Rated' },
  parseSitemap: (xml) =>
    parseSitemapUrls(xml, (loc) => loc.includes('/business/')).filter((e) => e.slug !== 'business'),
  extractArticle,
}).catch((err) => {
  console.error(err);
  process.exit(1);
});