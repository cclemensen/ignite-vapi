import type { PageContext } from '@ignite/agent-contract';
import { V1_MVP_PAGE_CONTENT } from './v1MvpPageContent.js';
import { V2_HARVEST_PAGE_CONTENT } from './v2HarvestPageContent.js';

export type DemoStepId = 'package' | 'review-details' | 'contract' | 'confirmation';

export interface DemoPage {
  route: string;
  title: string;
  shortTitle: string;
  step: DemoStepId;
  stepNumber: number;
  blurb: string;
  /** Plain-language summary the agent can relay about this screen. */
  agentSummary: string;
  checklist: string[];
  /** Example questions that work well on this step (shown in the UI). */
  suggestedQuestions: string[];
  /** Small, whitelisted, non-sensitive UI facts — the only `state` we ship. */
  state: Record<string, unknown>;
}

export const TOTAL_STEPS = 4;

export const PAGES: DemoPage[] = [
  {
    route: '/onboarding/package',
    title: 'Pick a package',
    shortTitle: 'Package',
    step: 'package',
    stepNumber: 1,
    blurb:
      'Choose the plan that fits your locations and marketing goals. You can adjust locations and add-ons before you sign — nothing is final until the contract step.',
    agentSummary:
      'The client is selecting a marketing package. Three tiers are available (Starter, Growth, Enterprise). Growth is currently selected at $1,200/mo for up to 5 locations, including Paid Media, Socius, and Earned modules.',
    checklist: [
      'Compare Starter, Growth, and Enterprise tiers',
      'Confirm the number of locations you need covered',
      'Note optional add-ons (extra locations, additional ad spend management)',
    ],
    suggestedQuestions: [
      'What\'s included in the Growth package?',
      'Can I change my package later?',
      'How many locations does my plan cover?',
    ],
    state: {
      activeTab: 'plans',
      plan: 'Growth',
      selectedPlan: 'Growth',
      planOptions: 'Starter, Growth, Enterprise',
      locationsIncluded: 5,
      monthlyPrice: '$1,200',
      modules: 'Paid Media, Socius, Earned',
    },
  },
  {
    route: '/onboarding/review',
    title: 'Review your details',
    shortTitle: 'Review',
    step: 'review-details',
    stepNumber: 2,
    blurb:
      'Double-check your business info, selected package, and service mix before we generate your agreement. Fix anything that looks wrong — you can still go back to change your package.',
    agentSummary:
      'The client is reviewing their onboarding summary: Acme Plumbing Co. on the Growth plan (5 locations), services Paid Media + Socius + Earned, primary contact owner@acme.com. Nothing is signed yet.',
    checklist: [
      'Verify legal business name and primary contact email',
      'Confirm package, location count, and included services',
      'Review billing contact if different from the signer',
    ],
    suggestedQuestions: [
      'What am I reviewing on this page?',
      'Can I go back and change my package?',
      'What services are included in my plan?',
    ],
    state: {
      activeTab: 'summary',
      businessName: 'Acme Plumbing Co.',
      plan: 'Growth',
      locations: 5,
      services: 'Paid Media, Socius, Earned',
      primaryContact: 'owner@acme.com',
      unsavedChanges: false,
    },
  },
  {
    route: '/onboarding/contract',
    title: 'Sign your contract',
    shortTitle: 'Contract',
    step: 'contract',
    stepNumber: 3,
    blurb:
      'Your agreement is ready for e-signature. Once signed, onboarding moves into activation — our team starts connecting your ad accounts and building your program.',
    agentSummary:
      'The client is on the contract step. Agreement is pending signature (12-month term, Growth plan, 5 locations). Signer on file: owner@acme.com. After signing, activation typically begins within 3–5 business days.',
    checklist: [
      'Read the term length and included locations',
      'Sign as an authorized representative',
      'Download a copy for your records',
    ],
    suggestedQuestions: [
      'What happens after I sign?',
      'Who needs to sign the contract?',
      'Can I download a copy before signing?',
    ],
    state: {
      activeTab: 'agreement',
      contractStatus: 'pending_signature',
      termMonths: 12,
      signerEmail: 'owner@acme.com',
      signatureRequested: true,
    },
  },
  {
    route: '/onboarding/confirmation',
    title: 'Confirmation',
    shortTitle: 'Done',
    step: 'confirmation',
    stepNumber: 4,
    blurb:
      'You\'re signed up. Next up: complete your data checklist so we can connect ad accounts, analytics, and social profiles. Your customer success manager will reach out within one business day.',
    agentSummary:
      'Onboarding signup is complete. Activation ETA is 3–5 business days. Next milestone: complete the data checklist (Google Ads CID, GA4 access, Meta Business Manager, etc.). CSM outreach within 1 business day.',
    checklist: [
      'Watch for an email with your data checklist link',
      'Gather access credentials for Google, Meta, and analytics',
      'Expect a welcome call from your customer success manager',
    ],
    suggestedQuestions: [
      'What do I do next?',
      'When does activation start?',
      'Where is my data checklist?',
    ],
    state: {
      activeTab: 'success',
      onboardingComplete: true,
      activationEta: '3-5 business days',
      nextStep: 'Complete your data checklist',
      csmOutreach: 'within 1 business day',
    },
  },
];

export function pageForRoute(route: string): DemoPage {
  return PAGES.find((page) => page.route === route) ?? PAGES[0]!;
}

/** Host-owned page copy — what the user sees, sent to the agent each turn. */
function buildExamplePageContent(page: DemoPage): string {
  return [
    `# ${page.title}`,
    '',
    page.blurb,
    '',
    page.agentSummary,
    '',
    '## Checklist on this step',
    ...page.checklist.map((item) => `- ${item}`),
  ].join('\n');
}

/**
 * The host app's one real integration job: map router + session to the contract.
 */
export function toPageContext(page: DemoPage, user: { id: string; role: string }): PageContext {
  return {
    product: 'onboarding',
    module: 'example',
    page: { route: page.route, title: page.title },
    flow: { name: 'client-onboarding', step: page.step, totalSteps: TOTAL_STEPS },
    user: { id: user.id, role: user.role, locale: 'en-US' },
    state: page.state,
    pageContent: buildExamplePageContent(page),
  };
}

/** Static demo tabs — product stays onboarding so the Gateway registry resolves. */
export function overviewContext(user: { id: string; role: string }): PageContext {
  return {
    product: 'onboarding',
    module: 'overview',
    page: { route: '/overview', title: 'Overview — Why AgentKit' },
    user: { id: user.id, role: user.role, locale: 'en-US' },
    pageContent: [
      '# Overview — Why AgentKit',
      '',
      'AgentKit is Ignite\'s reusable voice and chat agent layer — one integration that can sit atop onboarding, Rallio, EverConnect, or any platform. The host sends PageContext and pageContent each turn so the assistant knows what the user sees.',
      '',
      'Built once: SDK widget, Agent Gateway (Vapi proxy + server tools), and shared contract. Onboarding is the pilot in this demo.',
      '',
      'Context: snapshot at session start, live deltas on navigation, pageContent from the host, search_knowledge for shared onboarding how-tos, get_context and harvest tools for authoritative data.',
      '',
      'See the V1 MVP tab for what ships first; V2 Full client context tab for cross-system data.',
    ].join('\n'),
  };
}

export function v1Context(user: { id: string; role: string }): PageContext {
  return {
    product: 'onboarding',
    module: 'v1-mvp',
    page: { route: '/v1/mvp', title: 'V1 — MVP scope' },
    user: { id: user.id, role: user.role, locale: 'en-US' },
    pageContent: V1_MVP_PAGE_CONTENT,
    state: { phase: 'mvp' },
  };
}

export function embedContext(user: { id: string; role: string }): PageContext {
  return {
    product: 'onboarding',
    module: 'embed',
    page: { route: '/embed', title: 'Embed & use' },
    user: { id: user.id, role: user.role, locale: 'en-US' },
    pageContent: [
      '# Embed & use',
      '',
      'Mount PageContextProvider with your router, pass pageContent from your app state or CMS, and wire a host JWT for identity.',
      '',
      'The agent reads pageContent as ground truth for what is on screen — no separate markdown corpus per page.',
    ].join('\n'),
  };
}

export function v2Context(user: { id: string; role: string }): PageContext {
  return {
    product: 'onboarding',
    module: 'v2-harvest',
    page: { route: '/v2/client-context', title: 'V2 — Digital Twin Intelligence' },
    user: { id: user.id, role: user.role, locale: 'en-US' },
    pageContent: V2_HARVEST_PAGE_CONTENT,
    state: {
      phase: 'digital-twin',
      client: 'Acme Home Services',
      twinConnected: true,
      knowledgeTool: 'search_knowledge',
      nearTermTool: 'query_rallio_account',
    },
  };
}
