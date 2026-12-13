/**
 * Suggested questions on the welcome screen, chosen by the page the customer is
 * on (as the prototype does per workspace section). Launch scope: every prompt
 * is answerable from the Rallio Help Center — no account data or changes.
 * Icon names come from the prototype's icon set.
 */
export type SuggestedPrompt = [icon: string, text: string];

const HELP: SuggestedPrompt = ['help', 'Help me with Rallio'];

const BY_SECTION: Array<{ match: RegExp; prompts: SuggestedPrompt[] }> = [
  {
    match: /calendar|schedul/i,
    prompts: [['calendar', 'How do I schedule a post?'], ['calendar', 'How do I edit a scheduled post?'], HELP],
  },
  {
    match: /content|post|creator|media|library|gallery/i,
    prompts: [['calendar', 'How do I schedule a post?'], ['link', 'Connect a social account'], HELP],
  },
  {
    match: /review/i,
    prompts: [['star', 'Manage and respond to reviews'], ['link', 'Connect a social account'], HELP],
  },
  {
    match: /analytic|report|leaderboard/i,
    prompts: [['chart', 'How do I read my social analytics?'], ['chart', 'What does page analytics show?'], HELP],
  },
  {
    match: /setting|profile|account|connection|permission/i,
    prompts: [['link', 'Connect a social account'], ['sliders', 'How do I change my notification settings?'], HELP],
  },
  {
    match: /inbox|message/i,
    prompts: [['help', 'How do I manage my inbox?'], ['link', 'Connect a social account'], HELP],
  },
];

const DEFAULT_PROMPTS: SuggestedPrompt[] = [['calendar', 'How do I schedule a post?'], ['link', 'Connect a social account'], HELP];

export function promptsForPage(page: { route?: string; title?: string } | undefined): SuggestedPrompt[] {
  const key = `${page?.title ?? ''} ${page?.route ?? ''}`;
  return BY_SECTION.find((section) => section.match.test(key))?.prompts ?? DEFAULT_PROMPTS;
}

/** The prototype's quick follow-ups for "Help me with Rallio". */
export const HELP_TOPICS: Array<[label: string, question: string]> = [
  ['Schedule a post', 'How do I schedule a post?'],
  ['Connect a social account', 'Connect a social account'],
  ['Manage reviews', 'Manage and respond to reviews'],
];

export const isHelpMeRequest = (text: string): boolean => /^(help me with rallio|help with rallio)[?.!]*$/i.test(text.trim());

/** The prototype's "talk to a person" phrases: these open the consent step, not a model turn. */
export const isHumanRequest = (text: string): boolean =>
  /speak to (a )?(person|human)|contact support|talk to (a )?(person|human)|human support/i.test(text);
