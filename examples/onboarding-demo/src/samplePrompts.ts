/**
 * Sample prompts on the agent-only demo — one per stakeholder area (Rallio
 * platform, Help Desk(s), Intercom), each naming the system that answers it.
 * The Help desk prompt follows the knowledge base picked in the Developer panel.
 */
import {
  KNOWLEDGE_SOURCES,
  knowledgeSourceIdFor,
  sourceStatus,
  type LoadedKnowledge,
} from './knowledgeSources.js';
import type { SimulatedProfile } from './simulatedProfiles.js';

export interface SamplePrompt {
  id: string;
  label: string;
  message: string;
  /** What runs behind it, shown on the button for the teams watching. */
  source: string;
  /** Shown instead of `source` when the demo can't show this well right now. */
  caveat?: string;
}

/** The one simulated customer with seeded Intercom history (scripts/seed-intercom-history.mjs). */
const PROFILE_WITH_HISTORY = 'sim_fsr_1001';

export function buildSamplePrompts(profile: SimulatedProfile, loaded: LoadedKnowledge | null): SamplePrompt[] {
  const sourceId = knowledgeSourceIdFor(profile.brands);
  const kb = KNOWLEDGE_SOURCES.find((source) => source.id === sourceId);
  const kbStatus = kb ? sourceStatus(kb, loaded).status : 'unknown';
  const hasHistory = profile.accountId === PROFILE_WITH_HISTORY;

  return [
    {
      id: 'rallio-platform',
      label: 'Rallio platform',
      message: 'How do I schedule one post across all my locations?',
      source: 'Rallio help center · every brand',
    },
    {
      id: 'help-desk',
      label: 'Help desk',
      message: kb?.helpDeskQuestion ?? 'How do I dispute a lead I was charged for?',
      source: !kb
        ? 'Custom brand mix'
        : kb.brands.length === 0
          ? 'No brand selected · the agent asks which one'
          : `Knowledge base · ${kb.label}`,
      ...(kbStatus === 'not-loaded' ? { caveat: `${kb!.label} is draft · not loaded here` } : {}),
      ...(kbStatus === 'partial' ? { caveat: 'Some of these brands are draft · partly loaded' } : {}),
    },
    {
      id: 'talk-to-person',
      label: 'Talk to a person',
      message: "I'd like to talk to someone on the support team.",
      source: 'Intercom · live handoff to the Team tab',
    },
    {
      id: 'past-conversations',
      label: 'Past conversations',
      message: hasHistory ? 'Did my lead dispute go through?' : 'Have I contacted support about anything before?',
      source: 'Intercom · conversation history',
      ...(hasHistory ? {} : { caveat: 'History is seeded for the Five Star Rated profile' }),
    },
  ];
}
