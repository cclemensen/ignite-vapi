import type { HostIdentity, SupportHistoryConversation, SupportHistoryMessage, SupportHistoryResult } from '@ignite/agent-contract';
import {
  findContactByExternalId,
  fromIntercomHtml,
  getConversation,
  intercomEnabled,
  searchContactConversations,
  type IntercomConversation,
  type IntercomConversationPart,
} from './intercom.js';

/**
 * Past support conversations for the signed-in customer, from Intercom.
 *
 * Identity is the verified session's user id (Intercom `external_id`) — the
 * model cannot name another customer. Internal notes and anything not authored
 * by the customer, a teammate, or the Intercom bot are dropped before the text
 * reaches the model, and every message is trimmed.
 */

const MAX_MESSAGES_PER_CONVERSATION = 10;
const MAX_MESSAGE_CHARS = 600;
const CACHE_TTL_MS = 60_000;

const cache = new Map<string, { at: number; result: SupportHistoryResult }>();

const trim = (text: string): string => (text.length > MAX_MESSAGE_CHARS ? `${text.slice(0, MAX_MESSAGE_CHARS)}…` : text);

const iso = (seconds: number | undefined): string | undefined =>
  typeof seconds === 'number' ? new Date(seconds * 1000).toISOString() : undefined;

function fromAuthor(type: string | undefined): SupportHistoryMessage['from'] | undefined {
  if (type === 'admin') return 'teammate';
  if (type === 'bot') return 'bot';
  if (type === 'user' || type === 'lead' || type === 'contact') return 'customer';
  return undefined;
}

function toMessage(part: IntercomConversationPart): SupportHistoryMessage | undefined {
  // Internal notes are staff-only; assignment/state parts without a body carry no message.
  if (part.part_type === 'note' || !part.body) return undefined;
  const from = fromAuthor(part.author?.type);
  if (!from) return undefined;
  const text = fromIntercomHtml(part.body);
  if (!text) return undefined;
  return {
    from,
    ...(from !== 'customer' && part.author?.name ? { name: part.author.name } : {}),
    ...(iso(part.created_at) ? { at: iso(part.created_at)! } : {}),
    text: trim(text),
  };
}

function summarizeConversation(conversation: IntercomConversation, currentConversationId: string | undefined): SupportHistoryConversation {
  const opening = conversation.source?.body
    ? toMessage({ part_type: 'comment', body: conversation.source.body, created_at: conversation.created_at, author: conversation.source.author })
    : undefined;
  const parts = (conversation.conversation_parts?.conversation_parts ?? []).map(toMessage).filter((m): m is SupportHistoryMessage => Boolean(m));
  const messages = [...(opening ? [opening] : []), ...parts];
  // Keep the opening question plus the most recent exchange.
  const kept = messages.length > MAX_MESSAGES_PER_CONVERSATION ? [messages[0]!, ...messages.slice(-(MAX_MESSAGES_PER_CONVERSATION - 1))] : messages;

  const id = String(conversation.id);
  const subject = conversation.title?.trim() || conversation.source?.subject?.trim() || opening?.text.split('\n')[0]?.slice(0, 120);
  return {
    id,
    status: conversation.state ?? 'unknown',
    ...(subject ? { subject } : {}),
    ...(iso(conversation.created_at) ? { startedAt: iso(conversation.created_at)! } : {}),
    ...(iso(conversation.updated_at) ? { lastActivityAt: iso(conversation.updated_at)! } : {}),
    ...(id === currentConversationId ? { current: true } : {}),
    omittedMessages: messages.length - kept.length,
    messages: kept,
  };
}

export async function getSupportHistory(
  identity: HostIdentity,
  options: { limit?: number; maxLimit?: number; currentConversationId?: string } = {},
): Promise<SupportHistoryResult> {
  if (!intercomEnabled()) {
    return { found: false, source: 'intercom', conversations: [], error: 'Support history is not connected for this workspace.' };
  }

  const limit = Math.min(Math.max(options.limit ?? 3, 1), options.maxLimit ?? 5);
  const cacheKey = `${identity.userId}:${limit}:${options.currentConversationId ?? ''}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.result;

  const contact = await findContactByExternalId(identity.userId);
  if (!contact) {
    const result: SupportHistoryResult = { found: false, source: 'intercom', conversations: [] };
    cache.set(cacheKey, { at: Date.now(), result });
    return result;
  }

  const recent = (await searchContactConversations(contact.id)).slice(0, limit);
  const full = await Promise.all(recent.map((c) => getConversation(String(c.id))));
  const conversations = full.map((c) => summarizeConversation(c, options.currentConversationId));

  const result: SupportHistoryResult = {
    found: conversations.length > 0,
    source: 'intercom',
    conversations,
    note: 'Customer-visible messages only; internal notes are excluded. Dates are when the conversation happened.',
  };
  cache.set(cacheKey, { at: Date.now(), result });
  return result;
}

/** Test hook — the cache is per process. */
export function clearSupportHistoryCache(): void {
  cache.clear();
}
