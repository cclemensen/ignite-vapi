import { randomUUID } from 'node:crypto';
import type { HostIdentity, PageContext } from '@ignite/agent-contract';
import { env } from './env.js';

export interface TranscriptEntry {
  role: 'user' | 'assistant' | 'system';
  content: string;
  at: number;
}

export interface Session {
  id: string;
  product: string;
  identity: HostIdentity;
  /** Vapi chat id of the last turn; chains history via `previousChatId`. */
  previousChatId?: string;
  lastContext?: PageContext;
  lastFingerprint?: string;
  transcript: TranscriptEntry[];
  escalated: boolean;
  /** Set by the escalate tool so the next SSE frame can tell the widget. */
  pendingEscalationMessage?: string;
  /** DEMO ONLY: teammate replies from the mock team inbox, drained by polling. */
  pendingSupportMessages?: Array<{ text: string; at: number }>;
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

const ttlMs = () => env.SESSION_TTL_MINUTES * 60 * 1000;

export function createSession(product: string, identity: HostIdentity): Session {
  const now = Date.now();
  const session: Session = {
    id: `sess_${randomUUID()}`,
    product,
    identity,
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

export function linkChatId(session: Session, chatId: string): void {
  chatIdIndex.set(chatId, session.id);
  session.previousChatId = chatId;
  touch(session);
}

export function linkCallId(session: Session, callId: string): void {
  callIdIndex.set(callId, session.id);
  touch(session);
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

export function destroySession(sessionId: string): void {
  const session = sessions.get(sessionId);
  if (!session) return;
  for (const [chatId, id] of chatIdIndex) {
    if (id === sessionId) chatIdIndex.delete(chatId);
  }
  for (const [callId, id] of callIdIndex) {
    if (id === sessionId) callIdIndex.delete(callId);
  }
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
