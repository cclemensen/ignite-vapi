/**
 * Knowledge-base picker for the demo Developer panel.
 *
 * The Gateway selects help content by the brand(s) on the verified session, so
 * "switching knowledge base" means re-minting the simulated login with a preset
 * whose brands point at that corpus. Platform help (`brands: all`, e.g. Rallio
 * help center) is always searched alongside the brand corpus.
 */
import { gatewayUrl } from './gatewayUrl.js';

export interface KnowledgeSourceOption {
  id: string;
  label: string;
  /** Simulated login preset applied when this source is picked. */
  presetId: string;
  /** Brand ids the preset carries — empty means platform help only. */
  brands: string[];
  /** The "Help desk" sample prompt for this source: a question its corpus answers. */
  helpDeskQuestion: string;
}

export const KNOWLEDGE_SOURCES: KnowledgeSourceOption[] = [
  {
    id: 'platform',
    label: 'Rallio platform help only (no brand)',
    presetId: 'unknown',
    brands: [],
    // No brand on the session: the agent should ask which brand before answering.
    helpDeskQuestion: 'How do I dispute a lead I was charged for?',
  },
  {
    id: 'five-star-rated',
    label: 'Five Star Rated help center',
    presetId: 'five-star-rated',
    brands: ['five-star-rated'],
    helpDeskQuestion: 'How do I dispute a lead I was charged for?',
  },
  {
    id: 'best-pick-reports',
    label: 'Best Pick Reports help center',
    presetId: 'best-pick-reports',
    brands: ['best-pick-reports'],
    helpDeskQuestion: 'How are company scores calculated for my Best Pick listing?',
  },
  {
    id: 'ignite-visibility',
    label: 'Ignite Help Desk',
    presetId: 'ignite-visibility',
    brands: ['ignite-visibility'],
    helpDeskQuestion: 'Is a homepage redesign covered by the Help Desk?',
  },
  {
    id: 'socius',
    label: 'Socius',
    presetId: 'socius',
    brands: ['socius'],
    helpDeskQuestion: 'How do I request an edit to my website?',
  },
  {
    id: 'legacy-market-hardware',
    label: 'Market Hardware',
    presetId: 'market-hardware',
    brands: ['legacy-market-hardware'],
    helpDeskQuestion: 'How do I cancel my Market Hardware service?',
  },
  {
    id: 'legacy-jimmy-marketing',
    label: 'Jimmy Marketing',
    presetId: 'jimmy-marketing',
    brands: ['legacy-jimmy-marketing'],
    helpDeskQuestion: 'What happens to my website if I cancel?',
  },
  {
    id: 'legacy-qiigo',
    label: 'Qiigo',
    presetId: 'qiigo',
    brands: ['legacy-qiigo'],
    helpDeskQuestion: 'My card was declined — what should I do?',
  },
  {
    id: 'multi-brand',
    label: 'Multi-brand (FSR + BPR + Ignite)',
    presetId: 'multi-brand',
    brands: ['five-star-rated', 'best-pick-reports', 'ignite-visibility'],
    helpDeskQuestion: 'How do I dispute a lead I was charged for?',
  },
];

const sameBrands = (a: string[], b: string[]): boolean =>
  a.length === b.length && [...a].sort().every((id, i) => id === [...b].sort()[i]);

/** The source matching a profile's brands, or `custom` for hand-edited brand sets. */
export function knowledgeSourceIdFor(brands: string[]): string {
  return KNOWLEDGE_SOURCES.find((source) => sameBrands(source.brands, brands))?.id ?? 'custom';
}

/** Entries the Gateway loaded per brand id (`all` = platform help), from /healthz. */
export type LoadedKnowledge = Record<string, number>;

export async function fetchLoadedKnowledge(): Promise<LoadedKnowledge | null> {
  try {
    const response = await fetch(`${gatewayUrl}/healthz`);
    if (!response.ok) return null;
    const body = (await response.json()) as { knowledge?: { byBrand?: LoadedKnowledge } };
    return body.knowledge?.byBrand ?? null;
  } catch {
    return null;
  }
}

export type SourceStatus = 'loaded' | 'partial' | 'not-loaded' | 'unknown';

/**
 * Draft corpora are refused at boot in production, so on the hosted demo some
 * brands have nothing loaded and searches fall back to platform help.
 */
export function sourceStatus(source: KnowledgeSourceOption, loaded: LoadedKnowledge | null): { status: SourceStatus; entries: number } {
  if (!loaded) return { status: 'unknown', entries: 0 };
  const counts = (source.brands.length > 0 ? source.brands : ['all']).map((id) => loaded[id] ?? 0);
  const entries = counts.reduce((sum, n) => sum + n, 0);
  if (counts.every((n) => n > 0)) return { status: 'loaded', entries };
  return { status: entries > 0 ? 'partial' : 'not-loaded', entries };
}

export function statusLabel(status: SourceStatus, entries: number): string {
  switch (status) {
    case 'loaded':
      return `${entries} entries loaded`;
    case 'partial':
      return `partly loaded (${entries} entries) — some brands are draft`;
    case 'not-loaded':
      return 'not loaded here (draft) — answers fall back to platform help';
    default:
      return 'load status unavailable';
  }
}
