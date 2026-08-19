import type { PageContext } from '@ignite/agent-contract';

export interface DemoPage {
  route: string;
  title: string;
  step: string;
  stepNumber: number;
  blurb: string;
  checklist: string[];
  /** Small, whitelisted, non-sensitive UI facts — the only `state` we ship. */
  state: Record<string, unknown>;
}

export const TOTAL_STEPS = 5;

export const PAGES: DemoPage[] = [
  {
    route: '/onboarding/representatives',
    title: 'Add your representatives',
    step: 'representatives',
    stepNumber: 2,
    blurb:
      'Add the people who will manage your locations. Each representative gets access to the locations you assign them.',
    checklist: [
      'Add at least one representative per region',
      'Assign locations to each representative',
      'Confirm their email so they can be invited',
    ],
    state: { activeTab: 'people', unsavedChanges: true, representativesAdded: 2 },
  },
  {
    route: '/onboarding/contract',
    title: 'Review and sign your contract',
    step: 'contract',
    stepNumber: 4,
    blurb:
      'Your agreement is ready for signature. Once signed, your locations move into activation and publishing can begin.',
    checklist: ['Review the term and included locations', 'Sign as an authorized signer', 'Download a copy for your records'],
    state: { activeTab: 'agreement', unsavedChanges: false, signatureRequested: true },
  },
];

export function pageForRoute(route: string): DemoPage {
  return PAGES.find((page) => page.route === route) ?? PAGES[0]!;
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
  };
}

/** Static demo tabs — product stays onboarding so the Gateway registry resolves. */
export function overviewContext(user: { id: string; role: string }): PageContext {
  return {
    product: 'onboarding',
    module: 'overview',
    page: { route: '/overview', title: 'Overview — About AgentKit' },
    user: { id: user.id, role: user.role, locale: 'en-US' },
  };
}

export function embedContext(user: { id: string; role: string }): PageContext {
  return {
    product: 'onboarding',
    module: 'embed',
    page: { route: '/embed', title: 'Embed & use' },
    user: { id: user.id, role: user.role, locale: 'en-US' },
  };
}
