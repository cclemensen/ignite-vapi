/** Graph + demo mappings for the V2 Digital Twin story. Facts align with knowledge/acme/*.md. */

export type TwinChild = { id: string; label: string };
export type TwinNode = {
  id: string;
  label: string;
  peripheral?: boolean;
  children: TwinChild[];
};

export const IGNITE_TWIN_NODES: TwinNode[] = [
  {
    id: 'paid',
    label: 'Paid Media',
    children: [
      { id: 'google', label: 'Google Search' },
      { id: 'lsa', label: 'Local Services Ads' },
      { id: 'meta', label: 'Meta' },
      { id: 'budget', label: 'Budget Allocation' },
      { id: 'quality', label: 'Lead Quality' },
      { id: 'opt', label: 'Optimization' },
    ],
  },
  {
    id: 'seo',
    label: 'SEO',
    children: [
      { id: 'tech', label: 'Technical SEO' },
      { id: 'content', label: 'Content' },
      { id: 'local-seo', label: 'Local SEO' },
      { id: 'authority', label: 'Authority' },
    ],
  },
  {
    id: 'earned',
    label: 'Earned Media',
    peripheral: true,
    children: [
      { id: 'trust', label: 'Trust' },
      { id: 'brand-search', label: 'Brand Search Lift' },
      { id: 'amplify', label: 'PR Amplification' },
    ],
  },
  {
    id: 'cro',
    label: 'CRO',
    peripheral: true,
    children: [
      { id: 'lp', label: 'Landing Pages' },
      { id: 'calls', label: 'Call Tracking' },
      { id: 'mobile', label: 'Mobile Friction' },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics & Attribution',
    children: [
      { id: 'cac', label: 'CAC' },
      { id: 'roas', label: 'ROAS' },
      { id: 'offline', label: 'Offline Conversions' },
      { id: 'attr', label: 'Attribution' },
      { id: 'inc', label: 'Incrementality' },
    ],
  },
  {
    id: 'local',
    label: 'Local Marketing',
    children: [
      { id: 'gbp', label: 'Reviews / GBP' },
      { id: 'geos', label: 'Service Areas' },
      { id: 'capacity', label: 'Branch Capacity' },
    ],
  },
  {
    id: 'strategy',
    label: 'Strategy',
    children: [
      { id: 'outcomes', label: 'Business Outcomes' },
      { id: 'growth', label: 'Growth' },
      { id: 'efficiency', label: 'Efficiency' },
      { id: 'measure', label: 'Measurement' },
    ],
  },
];

export const IGNITE_KNOWLEDGE_TYPES = [
  'Principles',
  'Playbooks',
  'Heuristics',
  'Benchmarks',
  'Historical Experience',
];

export const ACME_TWIN_NODES: TwinNode[] = [
  {
    id: 'business',
    label: 'Business',
    children: [
      { id: 'hvac', label: 'HVAC · Plumbing · Electrical' },
      { id: 'locs', label: '32 locations' },
      { id: 'rev', label: '~$185M revenue' },
    ],
  },
  {
    id: 'goals',
    label: 'Goals',
    children: [
      { id: 'booked', label: '+15% booked appointments' },
      { id: 'cac', label: 'Reduce blended CAC 10%' },
      { id: 'markets5', label: '5 new markets' },
    ],
  },
  {
    id: 'people',
    label: 'People',
    children: [
      { id: 'ceo', label: 'Dana Whitfield · CEO' },
      { id: 'cmo', label: 'Marcus Ellison · CMO' },
      { id: 'cfo', label: 'Robert Kim · CFO' },
      { id: 'vpm', label: 'Priya Shah · VP Marketing' },
      { id: 'vpo', label: 'Elena Vasquez · VP Ops' },
    ],
  },
  {
    id: 'performance',
    label: 'Performance',
    children: [
      { id: 'search', label: 'Paid Search' },
      { id: 'lsa', label: 'Local Services Ads' },
      { id: 'meta', label: 'Meta' },
      { id: 'seo', label: 'SEO' },
    ],
  },
  {
    id: 'campaigns',
    label: 'Campaigns',
    peripheral: true,
    children: [
      { id: 'restructure', label: 'May 2026 restructure' },
      { id: 'brand-split', label: 'Brand / non-brand split' },
    ],
  },
  {
    id: 'markets',
    label: 'Markets',
    children: [
      { id: 'phx', label: 'Phoenix' },
      { id: 'dal', label: 'Dallas' },
      { id: 'tpa', label: 'Tampa' },
    ],
  },
  {
    id: 'meetings',
    label: 'Meetings',
    children: [
      { id: 'q2', label: 'Q2 QBR · May 21' },
      { id: 'q3', label: 'Q3 QBR · Aug 20' },
      { id: 'expand', label: 'Expansion planning' },
    ],
  },
  {
    id: 'decisions',
    label: 'Decisions',
    peripheral: true,
    children: [
      { id: 'hold', label: 'Hold $1.1M budget' },
      { id: 'nodesign', label: 'No website redesign' },
    ],
  },
  {
    id: 'history',
    label: 'History',
    peripheral: true,
    children: [
      { id: 'onboard', label: 'Ignite onboarding' },
      { id: 'attr', label: 'Attribution cleanup' },
      { id: 'restruct', label: 'Campaign restructure' },
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    children: [
      { id: 'cc', label: 'Call center' },
      { id: 'follow', label: 'Lead follow-up' },
      { id: 'book', label: 'Booking rate 51%' },
    ],
  },
];

export const ACME_KNOWLEDGE_FILES = [
  'knowledge/acme/ignite-expertise.md',
  'knowledge/acme/client-profile.md',
  'knowledge/acme/performance.md',
  'knowledge/acme/relationship-history.md',
  'knowledge/acme/meeting-notes.md',
  'knowledge/acme/strategic-context.md',
];

export type ContextUsed = {
  ignite: string[];
  acme: string[];
  signals: number;
};

export type DemoQuestion = {
  id: string;
  text: string;
  context: ContextUsed;
};

export const DEMO_QUESTIONS: DemoQuestion[] = [
  {
    id: 'trend',
    text: 'How has our paid media performed over the last six months?',
    context: {
      ignite: ['Paid Media Optimization', 'Measurement & Attribution'],
      acme: ['August Performance', 'Six-month Rollup', 'May Restructure'],
      signals: 4,
    },
  },
  {
    id: 'problem',
    text: 'Is paid media actually our biggest problem?',
    context: {
      ignite: ['Outcomes over CPL', 'Separate Media vs Operations'],
      acme: ['August Efficiency', 'Dallas Booking Rate', 'CFO Narrative'],
      signals: 5,
    },
  },
  {
    id: 'dallas',
    text: 'Why is Dallas underperforming Phoenix?',
    context: {
      ignite: ['Local Market Economics', 'Reviews Gate Paid Efficiency'],
      acme: ['Phoenix vs Dallas', 'Call-center SLA', 'GBP Ratings'],
      signals: 4,
    },
  },
  {
    id: 'qbr',
    text: 'What did we decide in our last QBR?',
    context: {
      ignite: ['Decision Framework', 'CAC Reporting'],
      acme: ['Q3 QBR · Aug 20', 'Hold $1.1M', 'Phoenix Increment Path'],
      signals: 5,
    },
  },
  {
    id: 'invest',
    text: 'Should we invest another $200K per month?',
    context: {
      ignite: ['Marginal Efficiency', 'Incrementality before Scale'],
      acme: ['Phoenix Capacity', 'Dallas Constraint', 'Last QBR Guardrails'],
      signals: 4,
    },
  },
  {
    id: 'cfo',
    text: 'What does our CFO care about most?',
    context: {
      ignite: ['Explain Cost in Finance Units', 'Blended CAC'],
      acme: ['Robert Kim', 'April CPL Challenge', 'CAC Target $241'],
      signals: 3,
    },
  },
  {
    id: 'markets',
    text: 'What should we fix before entering five new markets?',
    context: {
      ignite: ['Launch Readiness', 'Capacity Caps Media'],
      acme: ['5-Market Plan', 'Launch Checklist', 'Dallas Lesson'],
      signals: 4,
    },
  },
];

export const DEFAULT_CONTEXT_USED: ContextUsed = {
  ignite: ['Paid Media Optimization', 'Measurement & Attribution'],
  acme: ['August Performance', 'Dallas Market', 'Q3 QBR', 'CFO Priorities'],
  signals: 4,
};

export const CONNECTED_STEPS = [
  {
    id: 'principle',
    kind: 'Ignite principle',
    title: 'Optimize toward downstream business outcomes',
    relation: 'Applies to',
  },
  {
    id: 'goal',
    kind: 'Acme goal',
    title: '+15% booked appointments',
    relation: 'Measured by',
  },
  {
    id: 'kpi',
    kind: 'Acme KPI',
    title: '51% lead-to-booking (target 55%)',
    relation: 'Constrained by',
  },
  {
    id: 'ops',
    kind: 'Acme operational issue',
    title: 'Dallas call-center conversion',
    relation: 'Supports',
  },
  {
    id: 'rec',
    kind: 'Recommendation',
    title: 'Improve Dallas conversion before materially increasing media spend',
    relation: null,
  },
] as const;

export function matchDemoQuestion(text: string | undefined): DemoQuestion | undefined {
  if (!text) return undefined;
  const normalized = text.trim().toLowerCase();
  return DEMO_QUESTIONS.find((q) => q.text.toLowerCase() === normalized);
}
