import type { HostIdentity, SupportHistoryResult } from '@ignite/agent-contract';
import { MOCK_SUPPORT_HISTORY } from './demo/mockHistory.js';
import { env } from './env.js';
import { getSupportHistory } from './history.js';
import { intercomEnabled } from './intercom.js';

/** Conversations the widget's history view lists. */
export const HISTORY_LIST_LIMIT = 10;

/**
 * Support history for the widget: Intercom when connected; otherwise, for
 * simulated demo users on a Gateway with the demo inbox on, sample history.
 */
export async function supportHistoryFor(
  identity: HostIdentity,
  options: { limit?: number; currentConversationId?: string } = {},
): Promise<SupportHistoryResult> {
  if (!intercomEnabled() && env.DEMO_MOCK_SUPPORT_ENABLED && identity.simulated) {
    return { found: true, source: 'intercom', conversations: MOCK_SUPPORT_HISTORY.slice(0, options.limit ?? HISTORY_LIST_LIMIT) };
  }
  return getSupportHistory(identity, {
    limit: options.limit ?? HISTORY_LIST_LIMIT,
    maxLimit: HISTORY_LIST_LIMIT,
    ...(options.currentConversationId ? { currentConversationId: options.currentConversationId } : {}),
  });
}
