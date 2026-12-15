import type { KnowledgeImage, KnowledgeSource } from '@ignite/agent-contract';

/**
 * Intercom serves help-article screenshots from signed links that expire within
 * an hour or so. The corpus keeps only the permanent `/i/o/<id>/` part of each
 * link; this swaps in a current link read from the public article page.
 */
const INTERCOM_IMAGE = /^https:\/\/[^/]*(?:intercom-attachments|intercomcdn\.com)[^/]*\/i\/o\/(\d+)\//;
/** Well inside a signed link's lifetime, so a link is never stale when the widget loads it. */
const CACHE_MS = 5 * 60_000;
const FETCH_TIMEOUT_MS = 2_500;

const pages = new Map<string, { at: number; links: Promise<Map<string, string>> }>();

const imageId = (url: string): string | undefined => url.match(INTERCOM_IMAGE)?.[1];

async function readLinks(articleUrl: string): Promise<Map<string, string>> {
  const response = await fetch(articleUrl, {
    headers: { Accept: 'text/html' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const links = new Map<string, string>();
  for (const match of (await response.text()).matchAll(/src="(https:\/\/[^"]+)"/g)) {
    const url = match[1]!.replaceAll('&amp;', '&');
    const id = imageId(url);
    if (id && !links.has(id)) links.set(id, url);
  }
  return links;
}

function linksFor(articleUrl: string): Promise<Map<string, string>> {
  const cached = pages.get(articleUrl);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.links;
  const links = readLinks(articleUrl).catch(() => {
    pages.delete(articleUrl);
    return new Map<string, string>();
  });
  pages.set(articleUrl, { at: Date.now(), links });
  return links;
}

/** Starts reading an article's current links early, so the answer doesn't wait on it. */
export function warmImages(articleUrl: string, images: KnowledgeImage[] | undefined): void {
  if (/^https:\/\//.test(articleUrl) && images?.some((image) => imageId(image.url))) void linksFor(articleUrl);
}

/** Current links for an article's screenshots. Screenshots without a current link are dropped. */
export async function freshImages(articleUrl: string, images: KnowledgeImage[]): Promise<KnowledgeImage[]> {
  if (!images.some((image) => imageId(image.url))) return images;
  const links = /^https:\/\//.test(articleUrl) ? await linksFor(articleUrl) : new Map<string, string>();
  return images.flatMap((image) => {
    const id = imageId(image.url);
    if (!id) return [image];
    const url = links.get(id);
    return url ? [{ ...image, url }] : [];
  });
}

export async function withFreshImages(sources: KnowledgeSource[]): Promise<KnowledgeSource[]> {
  return Promise.all(
    sources.map(async ({ images, ...source }) => {
      const fresh = images?.length ? await freshImages(source.url, images) : [];
      return fresh.length ? { ...source, images: fresh } : source;
    }),
  );
}

/** For tests. */
export function clearImageCache(): void {
  pages.clear();
}
