/**
 * Simulated Rallio login profiles for the demo Developer panel.
 * Account ids are always `sim_*` so they never match fixture CRM rows or
 * production customer records.
 */

export const KNOWN_BRAND_IDS = [
  'five-star-rated',
  'best-pick-reports',
  'ignite-visibility',
  'socius',
  'legacy-market-hardware',
  'legacy-jimmy-marketing',
  'legacy-qiigo',
] as const;

export type KnownBrandId = (typeof KNOWN_BRAND_IDS)[number];

export const SERVICE_OPTIONS = [
  { id: 'paid_media', label: 'Paid Media' },
  { id: 'seo', label: 'SEO' },
  { id: 'local_seo', label: 'Local SEO' },
  { id: 'earned_media', label: 'Earned Media' },
  { id: 'help_desk', label: 'Help Desk' },
  { id: 'website', label: 'Website' },
] as const;

export type ServiceId = (typeof SERVICE_OPTIONS)[number]['id'];

export interface SimulatedProfile {
  /** Preset id, or `custom` after editing. */
  presetId: string;
  label: string;
  name: string;
  company: string;
  /** Always `sim_*` — never a production or fixture account id. */
  accountId: string;
  email: string;
  brands: string[];
  services: ServiceId[];
  location: string;
}

export const SIMULATED_PRESETS: SimulatedProfile[] = [
  {
    presetId: 'five-star-rated',
    label: 'Five Star Rated',
    name: 'Alex Rivera',
    company: 'Rivera Home Pros',
    accountId: 'sim_fsr_1001',
    email: 'alex.rivera@example.com',
    brands: ['five-star-rated'],
    services: ['paid_media', 'local_seo'],
    location: 'Austin, TX',
  },
  {
    presetId: 'best-pick-reports',
    label: 'Best Pick Reports',
    name: 'Sam Okonkwo',
    company: 'Ok Plumbing Group',
    accountId: 'sim_bpr_2002',
    email: 'sam.okonkwo@example.com',
    brands: ['best-pick-reports'],
    services: ['paid_media', 'seo'],
    location: 'Columbus, OH',
  },
  {
    presetId: 'ignite-visibility',
    label: 'Ignite Visibility / Help Desk',
    name: 'Taylor Nguyen',
    company: 'BrightPath Dental',
    accountId: 'sim_iv_3003',
    email: 'taylor.nguyen@example.com',
    brands: ['ignite-visibility'],
    services: ['help_desk', 'website', 'seo'],
    location: 'San Diego, CA',
  },
  {
    presetId: 'socius',
    label: 'Socius',
    name: 'Jordan Patel',
    company: 'Patel Multi-Location HVAC',
    accountId: 'sim_socius_4004',
    email: 'jordan.patel@example.com',
    brands: ['socius'],
    services: ['website', 'local_seo', 'paid_media'],
    location: 'Denver, CO',
  },
  {
    presetId: 'market-hardware',
    label: 'Market Hardware',
    name: 'Casey Brooks',
    company: 'Brooks Electric Co.',
    accountId: 'sim_mh_5005',
    email: 'casey.brooks@example.com',
    brands: ['legacy-market-hardware'],
    services: ['website', 'seo'],
    location: 'Nashville, TN',
  },
  {
    presetId: 'jimmy-marketing',
    label: 'Jimmy Marketing',
    name: 'Riley Chen',
    company: 'Chen Roofing Partners',
    accountId: 'sim_jm_6006',
    email: 'riley.chen@example.com',
    brands: ['legacy-jimmy-marketing'],
    services: ['paid_media', 'local_seo'],
    location: 'Phoenix, AZ',
  },
  {
    presetId: 'qiigo',
    label: 'Qiigo',
    name: 'Morgan Ellis',
    company: 'Ellis Med Spa',
    accountId: 'sim_qiigo_7007',
    email: 'morgan.ellis@example.com',
    brands: ['legacy-qiigo'],
    services: ['website', 'earned_media'],
    location: 'Atlanta, GA',
  },
  {
    presetId: 'multi-brand',
    label: 'Multi-brand customer',
    name: 'Jamie Torres',
    company: 'Torres Franchise Holdings',
    accountId: 'sim_multi_8008',
    email: 'jamie.torres@example.com',
    brands: ['five-star-rated', 'best-pick-reports', 'ignite-visibility'],
    services: ['paid_media', 'seo', 'local_seo', 'help_desk'],
    location: 'Chicago, IL',
  },
  {
    presetId: 'unknown',
    label: 'Unknown customer',
    name: 'Guest User',
    company: '',
    accountId: 'sim_unknown_0000',
    email: 'guest@example.com',
    brands: [],
    services: [],
    location: '',
  },
];

export const DEFAULT_SIMULATED_PROFILE: SimulatedProfile = structuredClone(
  SIMULATED_PRESETS.find((p) => p.presetId === 'unknown')!,
);

export function cloneProfile(profile: SimulatedProfile): SimulatedProfile {
  return {
    ...profile,
    brands: [...profile.brands],
    services: [...profile.services],
  };
}

/** Force simulated account ids so panel values cannot target real CRM rows. */
export function ensureSimAccountId(raw: string): string {
  const trimmed = raw.trim() || 'sim_custom';
  if (trimmed.startsWith('sim_')) return trimmed;
  return `sim_${trimmed.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`;
}

export function normalizeProfile(draft: SimulatedProfile): SimulatedProfile {
  const brands = draft.brands.filter((id) => (KNOWN_BRAND_IDS as readonly string[]).includes(id));
  const services = draft.services.filter((id) =>
    SERVICE_OPTIONS.some((option) => option.id === id),
  ) as ServiceId[];
  const accountId = ensureSimAccountId(draft.accountId);
  return {
    ...draft,
    name: draft.name.trim() || 'Simulated Customer',
    company: draft.company.trim(),
    email: draft.email.trim() || 'simulated@example.com',
    location: draft.location.trim(),
    accountId,
    brands,
    services,
    presetId: draft.presetId || 'custom',
  };
}
