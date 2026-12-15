import { randomUUID } from 'node:crypto';
import type { HostIdentity, KnowledgeChunk, KnowledgeSource, PageContext } from '@ignite/agent-contract';
import { env } from './env.js';
import { warmImages } from './help-images.js';

export interface TranscriptEntry {
  role: 'user' | 'assistant' | 'system';
  content: string;
  at: number;
}

export interface SupportMessage {
  text: string;
  at: number;
  /** `closed` = the teammate closed the conversation; the chat returns to the assistant. */
  kind?: 'message' | 'closed';
  author?: string;
}

export interface Handoff {
  provider: 'intercom';
  conversationId: string;
  contactId: string;
  open: boolean;
}

/**
 * What `/v1/voice/session` decided this session's next web call should be. The
 * voice proxy creates the call from this, never from the browser's request body.
 */
export interface VoiceBoot {
  assistantId: string;
  squadId?: string;
  variableValues: Record<string, unknown>;
}

/** One assistant chat inside a session: its own Vapi conversation chain. */
export interface ChatThread {
  /** Vapi chat id of this chat's last turn; chains history via `previousChatId`. */
  previousChatId?: string;
  /** Context fingerprint this chat last saw, to decide when to send a delta. */
  lastFingerprint?: string;
  /** Intercom conversation this chat's AI was last told about (once per team thread). */
  teamNoticeFor?: string;
  lastUsedAt: number;
}

/** Chats kept per session; the least recently used one is dropped beyond this. */
export const MAX_THREADS = 10;

export interface Session {
  id: string;
  product: string;
  identity: HostIdentity;
  /** Assistant chats by thread id (see `getThread`). */
  threads: Map<string, ChatThread>;
  lastContext?: PageContext;
  transcript: TranscriptEntry[];
  escalated: boolean;
  /** Set by the escalate tool so the next SSE frame can tell the widget. */
  pendingEscalationMessage?: string;
  /** Teammate replies (mock inbox or Intercom), drained by the widget's polling. */
  pendingSupportMessages?: SupportMessage[];
  /** Live human handoff: while `open`, user messages go to Intercom instead of Vapi. */
  handoff?: Handoff;
  /**
   * Help-center articles `search_knowledge` returned during the current chat
   * turn, in rank order. The chat route sends them as a `sources` frame and clears them.
   */
  pendingSources?: KnowledgeSource[];
  /** Single-use: set by voice boot, consumed by the voice proxy when it creates the call. */
  voiceBoot?: VoiceBoot;
  createdAt: number;
  updatedAt: number;
}

const MAX_TRANSCRIPT_ENTRIES = 100;

/**
 * In-memory for the crawl. Sessions are short-lived and losing one only costs
 * conversation history, so a single instance is fine; multi-instance deploys
 * swap this module for Redis without touching callers.
 */
const sessions = new Map<string, Session>();
/** Vapi chat id → AgentKit session id, so mid-turn tool calls can be resolved. */
const chatIdIndex = new Map<string, string>();
/** Vapi call id → AgentKit session id, for voice tool resolution. */
const callIdIndex = new Map<string, string>();
/** Intercom conversation id → AgentKit session id, for routing teammate replies. */
const handoffIndex = new Map<string, string>();

const ttlMs = () => env.SESSION_TTL_MINUTES * 60 * 1000;

export function createSession(product: string, identity: HostIdentity): Session {
  const now = Date.now();
  const session: Session = {
    id: `sess_${randomUUID()}`,
    product,
    identity,
    threads: new Map(),
    transcript: [],
    escalated: false,
    createdAt: now,
    updatedAt: now,
  };
  sessions.set(session.id, session);
  return session;
}

/**
 * Sessions are scoped to the identity that created them — a valid token for one
 * user must not be able to resume another user's conversation.
 */
export function getSession(sessionId: string, identity: HostIdentity, product: string): Session | undefined {
  const session = sessions.get(sessionId);
  if (!session) return undefined;
  if (Date.now() - session.updatedAt > ttlMs()) {
    destroySession(session.id);
    return undefined;
  }
  if (session.identity.userId !== identity.userId || session.product !== product) return undefined;
  return session;
}

/** Same ownership and expiry checks as `getSession`, for callers that don't know the product. */
export function getOwnedSession(sessionId: string, identity: HostIdentity): Session | undefined {
  const session = sessions.get(sessionId);
  return session ? getSession(sessionId, identity, session.product) : undefined;
}

export function getSessionById(sessionId: string): Session | undefined {
  return sessions.get(sessionId);
}

export function findSessionByChatId(chatId: string): Session | undefined {
  const sessionId = chatIdIndex.get(chatId);
  return sessionId ? sessions.get(sessionId) : undefined;
}

export function findSessionByCallId(callId: string): Session | undefined {
  const sessionId = callIdIndex.get(callId);
  return sessionId ? sessions.get(sessionId) : undefined;
}

/** The session's chat with this id, created on first use; evicts the least recently used past MAX_THREADS. */
export function getThread(session: Session, threadId: string): ChatThread {
  let thread = session.threads.get(threadId);
  if (!thread) {
    thread = { lastUsedAt: Date.now() };
    session.threads.set(threadId, thread);
    if (session.threads.size > MAX_THREADS) {
      const [oldestId] = [...session.threads].sort(([, a], [, b]) => a.lastUsedAt - b.lastUsedAt)[0]!;
      session.threads.delete(oldestId);
    }
  }
  thread.lastUsedAt = Date.now();
  return thread;
}

export function linkChatId(session: Session, thread: ChatThread, chatId: string): void {
  chatIdIndex.set(chatId, session.id);
  thread.previousChatId = chatId;
  touch(session);
}

export function linkCallId(session: Session, callId: string): void {
  callIdIndex.set(callId, session.id);
  touch(session);
}

export function linkHandoff(session: Session, handoff: Handoff): void {
  session.handoff = handoff;
  handoffIndex.set(handoff.conversationId, session.id);
  touch(session);
}

export function findSessionByHandoff(conversationId: string): Session | undefined {
  const sessionId = handoffIndex.get(conversationId);
  return sessionId ? sessions.get(sessionId) : undefined;
}

export function pushSupportMessage(session: Session, message: Omit<SupportMessage, 'at'>): void {
  session.pendingSupportMessages ??= [];
  session.pendingSupportMessages.push({ ...message, at: Date.now() });
  touch(session);
}

/** Articles shown under one answer. */
export const MAX_SOURCES = 2;
/** Screenshots kept per article: from the section that matched best. */
export const MAX_SOURCE_IMAGES = 3;

/** Keeps the distinct articles (by URL) a knowledge search surfaced this turn. */
export function recordSources(session: Session, chunks: KnowledgeChunk[]): void {
  const sources = session.pendingSources ?? [];
  for (const chunk of chunks) {
    if (sources.length >= MAX_SOURCES) break;
    const url = chunk.sourceUrl;
    const title = chunk.articleTitle ?? chunk.title;
    if (!url || !/^https:\/\//.test(url) || sources.some((s) => s.url === url)) continue;
    const images = chunk.images?.slice(0, MAX_SOURCE_IMAGES);
    warmImages(url, images);
    sources.push({ title, url, ...(images?.length ? { images } : {}) });
  }
  session.pendingSources = sources;
}

export function appendTranscript(session: Session, entry: Omit<TranscriptEntry, 'at'>): void {
  session.transcript.push({ ...entry, at: Date.now() });
  if (session.transcript.length > MAX_TRANSCRIPT_ENTRIES) {
    session.transcript.splice(0, session.transcript.length - MAX_TRANSCRIPT_ENTRIES);
  }
  touch(session);
}

export function renderTranscript(session: Session, limit = 20): string {
  return session.transcript
    .slice(-limit)
    .map((entry) => `${entry.role}: ${entry.content}`)
    .join('\n');
}

export function touch(session: Session): void {
  session.updatedAt = Date.now();
}

function destroySession(sessionId: string): void {
  const session = sessions.get(sessionId);
  if (!session) return;
  for (const [chatId, id] of chatIdIndex) {
    if (id === sessionId) chatIdIndex.delete(chatId);
  }
  for (const [callId, id] of callIdIndex) {
    if (id === sessionId) callIdIndex.delete(callId);
  }
  if (session.handoff) handoffIndex.delete(session.handoff.conversationId);
  sessions.delete(sessionId);
}

export function sweepExpiredSessions(): number {
  const cutoff = Date.now() - ttlMs();
  let removed = 0;
  for (const [id, session] of sessions) {
    if (session.updatedAt < cutoff) {
      destroySession(id);
      removed += 1;
    }
  }
  return removed;
}

export function sessionCount(): number {
  return sessions.size;
}
