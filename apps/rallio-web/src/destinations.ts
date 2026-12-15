/**
 * Rallio screens an answer can offer to open. Answers name screens as on-screen
 * labels: **bold** in the assistant's replies (`prompts/rallio.md` asks for
 * that, though the model doesn't always comply), ‘quoted’ in some Help Center
 * text, or capitalized mid-sentence in a step ("…then Reviews"). Only names on
 * this list become a button, so a stray word never sends the customer
 * somewhere unexpected. The host maps `id` to its own route through the
 * `navigate` option.
 */
export interface RallioDestination {
  /** Stable id to route on: `creator`, `calendar`, `media`, `reviews`, `analytics`, `settings`. */
  id: string;
  /** Screen name shown on the button. */
  label: string;
}

const DESTINATIONS: Array<RallioDestination & { names: RegExp }> = [
  { id: 'creator', label: 'Creator', names: /^(content |post )?creator$/i },
  { id: 'calendar', label: 'Calendar', names: /^(content )?calendar$/i },
  { id: 'media', label: 'Media Gallery', names: /^media (gallery|library)$/i },
  { id: 'reviews', label: 'Reviews', names: /^(reviews?|reputation)$/i },
  { id: 'analytics', label: 'Analytics', names: /^analytics$/i },
  { id: 'settings', label: 'Settings', names: /^(account |notification )?settings$/i },
];

const PATH_SEPARATOR = /\s*(?:→|->|›|>)\s*/;
const QUOTED = /[‘“"']([^‘’“”"'\n]{2,40})[’”"']/g;
// Case-sensitive on purpose: "then Reviews" names the screen, "your reviews" doesn't.
const PLAIN_NAME = /\b(Content Creator|Post Creator|Creator|Content Calendar|Calendar|Media Gallery|Media Library|Reviews|Reputation|Analytics|Settings)\b/g;

const clean = (label: string) => label.replace(/\s+/g, ' ').replace(/[\s:.,]+$/, '').trim();

/** Screen names capitalized mid-sentence. (No lookbehind: older Safari can't parse it.) */
const plainNames = (text: string): string[] =>
  Array.from(text.matchAll(PLAIN_NAME))
    .filter((m) => /[^\s.!?:]\s*$/.test(text.slice(0, m.index)))
    .map((m) => m[1]!);

/** On-screen labels in a rendered answer: bold, then quoted, then names written plainly in steps. */
export function labelsIn(root: HTMLElement): string[] {
  const bold = Array.from(root.querySelectorAll('strong'), (el) => el.textContent ?? '');
  const quoted = Array.from((root.textContent ?? '').matchAll(QUOTED), (m) => m[1]!);
  const plain = Array.from(root.querySelectorAll('li'), (li) => plainNames(li.textContent ?? '')).flat();
  return [...bold, ...quoted, ...plain];
}

/**
 * The first known screen the answer points to. A path like "Content → Creator"
 * resolves by its last step, then its first ("Analytics → Social" → Analytics).
 * Nothing is offered when that screen is the page the customer is already on.
 */
export function findDestination(labels: string[], currentPage?: string): RallioDestination | undefined {
  const here = clean(currentPage ?? '');
  for (const label of labels) {
    const path = clean(label).split(PATH_SEPARATOR).filter(Boolean);
    for (const name of [path[path.length - 1], path[0]]) {
      const hit = name ? DESTINATIONS.find((d) => d.names.test(name)) : undefined;
      if (!hit) continue;
      if (here && hit.names.test(here)) return undefined;
      return { id: hit.id, label: hit.label };
    }
  }
  return undefined;
}
