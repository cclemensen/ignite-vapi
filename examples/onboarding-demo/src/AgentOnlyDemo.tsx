import type { PageContext } from '@ignite/agent-contract';
import { AgentWidget, PageContextProvider, useCreateAgent } from '@ignite/agent-sdk/react';
import { useEffect, useMemo, useState } from 'react';
import { DemoSupportPoller } from './DemoSupportPoller.js';
import { getHostSession } from './hostSession.js';

declare const __GATEWAY_URL__: string;

const gatewayUrl = __GATEWAY_URL__ || window.location.origin;

const RALLIO_LOGO = 'https://www.rallio.com/wp-content/uploads/2025/07/logoR-3-IV-B-white.svg';

const SUGGESTIONS = [
  { label: 'Help center', message: 'How do I submit a lead dispute?' },
  { label: 'Rallio platform', message: 'How do I create and schedule a social post in Rallio?' },
  { label: 'Talk to a person', message: 'I need to speak with someone on the support team.' },
  { label: 'Open a ticket', message: 'I need to open a support ticket for an issue on my account.' },
] as const;

/** Stands in for the brand a real host app would know from the signed-in account. */
const DEMO_BRANDS = [
  { id: 'five-star-rated', label: 'Five Star Rated' },
  { id: 'best-pick-reports', label: 'Best Pick Reports' },
  { id: '', label: 'Unknown (agent asks)' },
] as const;

type DemoBrand = (typeof DEMO_BRANDS)[number]['id'];

function supportDemoContext(user: { id: string; role: string }, brand: DemoBrand): PageContext {
  return {
    product: 'onboarding',
    module: 'support-demo',
    page: { route: '/support', title: 'Rallio customer support' },
    user: { id: user.id, role: user.role, locale: 'en-US' },
    ...(brand ? { state: { brand } } : {}),
    pageContent: [
      '# Rallio customer support',
      '',
      'This assistant can: search synced knowledge bases, answer Rallio platform how-tos when documented, hand off to a human teammate, and route account-specific requests to create or track a ticket.',
    ].join('\n'),
  };
}

interface AgentOnlyDemoProps {
  user: { id: string; role: string };
}

/** Production Render host: Rallio-styled support demo (matches rallio.com marketing). */
export function AgentOnlyDemo({ user }: AgentOnlyDemoProps) {
  const [voiceEnabled, setVoiceEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    document.title = 'Support — Rallio demo';
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`${gatewayUrl}/healthz`);
        const body = (await res.json()) as { voice?: boolean };
        if (!cancelled) setVoiceEnabled(Boolean(body.voice));
      } catch {
        if (!cancelled) setVoiceEnabled(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (voiceEnabled === null) {
    return (
      <div className="shell agent-demo-shell rallio-skin">
        <header className="rallio-topbar">
          <a className="rallio-logo-link" href="https://www.rallio.com/" target="_blank" rel="noreferrer">
            <img className="rallio-logo" src={RALLIO_LOGO} alt="Rallio" width={132} height={36} />
          </a>
          <span className="rallio-topbar-badge">Internal demo</span>
        </header>
        <main className="rallio-layout">
          <p className="rallio-intro-hint">Loading assistant…</p>
        </main>
      </div>
    );
  }

  return <AgentOnlyDemoReady user={user} voiceEnabled={voiceEnabled} />;
}

function AgentOnlyDemoReady({ user, voiceEnabled }: { user: { id: string; role: string }; voiceEnabled: boolean }) {
  const [brand, setBrand] = useState<DemoBrand>('five-star-rated');
  const context = useMemo(() => supportDemoContext(user, brand), [user, brand]);

  const agent = useCreateAgent({
    gatewayUrl,
    getHostToken: async () => (await getHostSession()).token,
    product: 'onboarding',
    ui: {
      title: 'Rallio assistant',
      subtitle: 'Knowledge, platform help, people & tickets',
      greeting:
        "Hi — I can look up your knowledge bases, help with Rallio when it's in our docs, connect you with a person, or start a support ticket. What do you need?",
      launcherLabel: 'Ask Rallio',
      placeholder: 'Ask anything or describe what you need…',
      accentColor: '#2584F2',
      theme: 'light',
      startOpen: true,
      voiceEnabled,
    },
  });

  const onSuggestion = (text: string) => {
    agent.open();
    void agent.sendMessage(text);
  };

  return (
    <PageContextProvider agent={agent} context={context}>
      <div className="shell agent-demo-shell rallio-skin">
        <header className="rallio-topbar">
          <a className="rallio-logo-link" href="https://www.rallio.com/" target="_blank" rel="noreferrer">
            <img className="rallio-logo" src={RALLIO_LOGO} alt="Rallio" width={132} height={36} />
          </a>
          <span className="rallio-topbar-badge">Internal demo</span>
        </header>

        <main className="rallio-layout">
          <section className="rallio-intro" aria-label="Sample prompts">
            <label className="rallio-brand-picker">
              <span>Customer brand</span>
              <select value={brand} onChange={(e) => setBrand(e.target.value as DemoBrand)}>
                {DEMO_BRANDS.map(({ id, label }) => (
                  <option key={id || 'unknown'} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <p className="rallio-intro-hint">Sample prompts — click to send into chat.</p>
            <div className="agent-demo-chips" role="group" aria-label="Try an example">
              {SUGGESTIONS.map(({ label, message }) => (
                <button
                  key={label}
                  type="button"
                  className="agent-demo-chip"
                  onClick={() => onSuggestion(message)}
                >
                  <span className="agent-demo-chip-label">{label}</span>
                  <span className="agent-demo-chip-hint">{message}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="rallio-chat-column" aria-label="Chat">
            <AgentWidget className="agent-demo-widget-host" />
          </section>
        </main>

        <footer className="rallio-footer">
          <a href="https://www.ignitevisibility.com/" target="_blank" rel="noreferrer">
            An Ignite Visibility Company
          </a>
        </footer>

        <DemoSupportPoller />
      </div>
    </PageContextProvider>
  );
}