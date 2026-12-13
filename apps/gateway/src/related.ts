import type { SupportHistoryConversation } from '@ignite/agent-contract';

/**
 * Finds the earlier support conversation a new question is most likely about,
 * by word overlap with its subject and the customer's opening message. Cheap
 * and explainable on purpose: it only decides whether to *ask* the customer.
 */

const STOPWORDS = new Set(
  'the and for are but not you your yours with this that have has had was were can cant cannot could would should how what when where why who which into from about just get got its my mine our out off too very will able unable dont does did doing help need want please there their them they then than also some any all one still trouble issue problem rallio'.split(
    ' ',
  ),
);

const stem = (word: string): string => word.replace(/(ings?|ed|es|s)$/, '');

export function keywords(text: string): Set<string> {
  const words = text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return new Set(words.map(stem).filter((w) => w.length >= 3));
}

/** Minimum shared keywords, and share of the question's keywords, for a match. */
const MIN_SHARED = 2;
const MIN_COVERAGE = 0.5;

export function findRelatedConversation(
  query: string,
  conversations: SupportHistoryConversation[],
): SupportHistoryConversation | undefined {
  const asked = keywords(query);
  if (asked.size < MIN_SHARED) return undefined;

  let best: { conversation: SupportHistoryConversation; shared: number } | undefined;
  for (const conversation of conversations) {
    if (conversation.current) continue;
    const opening = conversation.messages.find((m) => m.from === 'customer')?.text ?? '';
    const known = keywords(`${conversation.subject ?? ''} ${opening}`);
    let shared = 0;
    for (const word of asked) if (known.has(word)) shared += 1;
    if (shared < MIN_SHARED || shared / asked.size < MIN_COVERAGE) continue;
    if (!best || shared > best.shared) best = { conversation, shared };
  }
  return best?.conversation;
}
