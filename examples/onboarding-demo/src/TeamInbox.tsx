import { useCallback, useEffect, useState } from 'react';

declare const __GATEWAY_URL__: string;

interface MockEscalation {
  sessionId: string;
  reason: string;
  contextSummary: string;
  escalatedAt: number;
}

function relativeTime(at: number): string {
  const seconds = Math.round((Date.now() - at) / 1000);
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.round(minutes / 60)}h ago`;
}

export function TeamInbox() {
  const [escalations, setEscalations] = useState<MockEscalation[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [sending, setSending] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const poll = useCallback(async () => {
    try {
      const res = await fetch(`${__GATEWAY_URL__}/v1/demo/escalations`);
      if (res.status === 404) {
        setUnavailable(true);
        setEscalations([]);
        return;
      }
      if (!res.ok) return;
      setUnavailable(false);
      const body = (await res.json()) as { escalations?: MockEscalation[] };
      setEscalations(body.escalations ?? []);
    } catch {
      /* best-effort poll */
    }
  }, []);

  useEffect(() => {
    void poll();
    const id = setInterval(() => void poll(), 3000);
    return () => clearInterval(id);
  }, [poll]);

  const sendReply = async (sessionId: string) => {
    const text = drafts[sessionId]?.trim();
    if (!text) return;

    setSending(sessionId);
    try {
      const res = await fetch(`${__GATEWAY_URL__}/v1/demo/escalations/${encodeURIComponent(sessionId)}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (res.ok) {
        setDrafts((prev) => ({ ...prev, [sessionId]: '' }));
        void poll();
      }
    } finally {
      setSending(null);
    }
  };

  return (
    <main className="team-inbox">
      <header className="team-inbox-header">
        <div>
          <p className="team-inbox-kicker">Demo only — not Slack</p>
          <h1># agentkit-demo-escalations</h1>
          <p className="team-inbox-blurb">
            Play the teammate role during the escalation demo. Escalations from the client chat appear here;
            your reply shows up in their widget as a <strong>Support team</strong> message.
          </p>
        </div>
        <a className="team-inbox-back" href="#overview">
          ← Back to demo
        </a>
      </header>

      {unavailable ? (
        <section className="card team-inbox-empty">
          <p className="prose">
            Mock team inbox is off. Set <code>DEMO_MOCK_SUPPORT_ENABLED=true</code> on the Gateway and restart.
          </p>
        </section>
      ) : escalations.length === 0 ? (
        <section className="card team-inbox-empty">
          <p className="prose">No open escalations. Ask for a person in the client chat tab to create one.</p>
        </section>
      ) : (
        <ul className="team-inbox-list">
          {escalations.map((item) => (
            <li key={item.sessionId} className="card team-inbox-card">
              <div className="team-inbox-card-head">
                <strong>{item.reason}</strong>
                <span className="team-inbox-time">{relativeTime(item.escalatedAt)}</span>
              </div>
              <p className="team-inbox-context">{item.contextSummary}</p>
              <p className="team-inbox-session">
                Session <code>{item.sessionId}</code>
              </p>
              <div className="team-inbox-reply">
                <textarea
                  rows={2}
                  placeholder="Type your reply to the client…"
                  value={drafts[item.sessionId] ?? ''}
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [item.sessionId]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void sendReply(item.sessionId);
                    }
                  }}
                />
                <button
                  type="button"
                  className="team-inbox-send"
                  disabled={sending === item.sessionId || !(drafts[item.sessionId]?.trim())}
                  onClick={() => void sendReply(item.sessionId)}
                >
                  {sending === item.sessionId ? 'Sending…' : 'Send reply'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
