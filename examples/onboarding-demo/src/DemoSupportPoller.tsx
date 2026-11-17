import { useAgent, useAgentState } from '@ignite/agent-sdk/react';
import { useCallback, useEffect, useRef } from 'react';
import { getHostSession } from './hostSession.js';

declare const __GATEWAY_URL__: string;

interface SupportMessage {
  text: string;
  at: number;
  kind?: 'message' | 'closed';
  author?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createSupportBubble(msg: SupportMessage): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'demo-support-bubble';
  const label = msg.kind === 'closed' ? 'Conversation closed' : msg.author ? `${msg.author} · Rallio team` : 'Support team';
  el.innerHTML = `
    <div class="demo-support-meta">
      <span class="demo-support-icon" aria-hidden="true">👤</span>
      <span class="demo-support-label">${escapeHtml(label)}</span>
    </div>
    <p>${escapeHtml(msg.text)}</p>
  `;
  return el;
}

/**
 * Polls the Gateway for teammate replies and injects them into the SDK widget's
 * message list. Demo-only — re-syncs after widget re-renders wipe the DOM.
 */
export function DemoSupportPoller() {
  const agent = useAgent();
  const state = useAgentState(agent);
  const messagesRef = useRef<SupportMessage[]>([]);

  const syncBubbles = useCallback(() => {
    const list = document.querySelector('.agentkit-messages');
    if (!list) return;

    list.querySelectorAll('.demo-support-bubble').forEach((node) => node.remove());
    for (const msg of messagesRef.current) {
      list.append(createSupportBubble(msg));
    }
    list.scrollTop = list.scrollHeight;
  }, []);

  const handoffOpenRef = useRef(false);

  useEffect(() => {
    if (!state.sessionId) return undefined;

    let cancelled = false;

    const poll = async () => {
      try {
        const { token } = await getHostSession();
        if (!token || cancelled) return;

        const res = await fetch(`${__GATEWAY_URL__}/v1/sessions/${encodeURIComponent(state.sessionId!)}/support-messages`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || cancelled) return;

        const body = (await res.json()) as { messages?: SupportMessage[]; handoffOpen?: boolean };
        if (body.handoffOpen) handoffOpenRef.current = true;
        const incoming = body.messages ?? [];
        if (incoming.length === 0 && !body.handoffOpen && !handoffOpenRef.current && !state.escalated) return;

        const seen = new Set(messagesRef.current.map((m) => m.at));
        for (const msg of incoming) {
          if (seen.has(msg.at)) continue;
          messagesRef.current.push(msg);
        }
        syncBubbles();
        // The teammate closed the conversation: the assistant answers again.
        if (incoming.some((m) => m.kind === 'closed')) agent.resumeAssistant();
      } catch {
        /* polling is best-effort */
      }
    };

    const interval = setInterval(() => void poll(), 3000);
    void poll();

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [agent, state.escalated, state.sessionId, syncBubbles]);

  useEffect(() => {
    handoffOpenRef.current = false;
  }, [state.sessionId]);

  // Keep the team's messages in the history after a handoff ends; drop them only for a new session.
  useEffect(() => {
    messagesRef.current = [];
  }, [state.sessionId]);

  useEffect(() => {
    const off = agent.on('state', () => {
      if (messagesRef.current.length > 0) requestAnimationFrame(syncBubbles);
    });
    return off;
  }, [agent, syncBubbles]);

  return null;
}
