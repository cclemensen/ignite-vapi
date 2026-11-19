import { useAgent, useAgentState } from '@ignite/agent-sdk/react';
import { useCallback, useEffect, useRef } from 'react';
import { currentHostToken } from './hostSession.js';
import { gatewayUrl } from './gatewayUrl.js';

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

function removeSupportBubbles(): void {
  document.querySelectorAll('.demo-support-bubble').forEach((node) => node.remove());
}

/**
 * Polls the Gateway for teammate replies and injects them into the SDK widget's
 * message list. Demo-only — re-syncs after widget re-renders wipe the DOM.
 */
export function DemoSupportPoller() {
  const agent = useAgent();
  const state = useAgentState(agent);
  const messagesRef = useRef<SupportMessage[]>([]);
  const handoffOpenRef = useRef(false);
  /** After Intercom closes the conversation, stop injecting green bubbles so new turns stay at the bottom. */
  const handoffEndedRef = useRef(false);

  const isHandoffActive = useCallback(() => {
    const escalated = agent.getState().escalated;
    return (escalated || handoffOpenRef.current) && !handoffEndedRef.current;
  }, [agent]);

  const syncBubbles = useCallback((scrollToBottom: boolean) => {
    if (!isHandoffActive()) {
      removeSupportBubbles();
      return;
    }

    const list = document.querySelector('.agentkit-messages');
    if (!list) return;

    list.querySelectorAll('.demo-support-bubble').forEach((node) => node.remove());
    for (const msg of messagesRef.current) {
      if (msg.kind === 'closed') continue;
      list.append(createSupportBubble(msg));
    }
    if (scrollToBottom) list.scrollTop = list.scrollHeight;
  }, [isHandoffActive]);

  const endHandoff = useCallback(
    (closedNotice?: string) => {
      handoffEndedRef.current = true;
      handoffOpenRef.current = false;
      messagesRef.current = [];
      removeSupportBubbles();
      agent.resumeAssistant(closedNotice);
    },
    [agent],
  );

  useEffect(() => {
    if (!state.sessionId) return undefined;

    let cancelled = false;

    const poll = async () => {
      try {
        // Use the active simulated/host token — do not remint the default Acme session.
        const token = currentHostToken();
        if (!token || cancelled) return;

        const res = await fetch(`${gatewayUrl}/v1/sessions/${encodeURIComponent(state.sessionId!)}/support-messages`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok || cancelled) return;

        const body = (await res.json()) as { messages?: SupportMessage[]; handoffOpen?: boolean };
        if (body.handoffOpen) handoffOpenRef.current = true;
        if (!body.handoffOpen && handoffOpenRef.current && !handoffEndedRef.current) {
          endHandoff();
          return;
        }

        const incoming = body.messages ?? [];
        if (incoming.length === 0 && !body.handoffOpen && !handoffOpenRef.current && !state.escalated) return;

        const closed = incoming.find((m) => m.kind === 'closed');
        const seen = new Set(messagesRef.current.map((m) => m.at));
        let added = false;
        for (const msg of incoming) {
          if (seen.has(msg.at)) continue;
          messagesRef.current.push(msg);
          added = true;
        }

        if (closed) {
          endHandoff(closed.text);
          return;
        }

        if (added && isHandoffActive()) syncBubbles(true);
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
  }, [agent, state.escalated, state.sessionId, endHandoff, syncBubbles]);

  useEffect(() => {
    handoffOpenRef.current = false;
    handoffEndedRef.current = false;
  }, [state.sessionId]);

  useEffect(() => {
    messagesRef.current = [];
    removeSupportBubbles();
  }, [state.sessionId]);

  useEffect(() => {
    const off = agent.on('state', () => {
      if (!isHandoffActive() || messagesRef.current.length === 0) return;
      requestAnimationFrame(() => syncBubbles(false));
    });
    return off;
  }, [agent, isHandoffActive, syncBubbles]);

  return null;
}