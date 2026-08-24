export interface MockEscalation {
  sessionId: string;
  reason: string;
  contextSummary: string;
  escalatedAt: number;
}

/** In-memory, one open escalation per session — fine for a demo, no persistence needed. */
const inbox = new Map<string, MockEscalation>();

export function recordMockEscalation(sessionId: string, reason: string, contextSummary: string): void {
  inbox.set(sessionId, { sessionId, reason, contextSummary, escalatedAt: Date.now() });
}

export function listMockEscalations(): MockEscalation[] {
  return [...inbox.values()].sort((a, b) => b.escalatedAt - a.escalatedAt);
}

export function resolveMockEscalation(sessionId: string): void {
  inbox.delete(sessionId);
}
