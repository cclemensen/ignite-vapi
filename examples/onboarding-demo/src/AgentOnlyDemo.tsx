import type { PageContext } from '@ignite/agent-contract';
import { AgentWidget, PageContextProvider, useCreateAgent } from '@ignite/agent-sdk/react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { gatewayUrl } from './gatewayUrl.js';
import { clearHostSession, getHostSession } from './hostSession.js';

const RALLIO_LOGO = 'https://www.rallio.com/wp-content/uploads/2025/07/logoR-3-IV-B-white.svg';
const HELP_CENTER = 'https://intercom.help/ralliohelpcenter/en/';

const RALLIO_CUSTOMER = {
  name: 'Rallio Customer',
  email: 'customer@example.com',
  accountId: 'sim_rallio_1001',
  company: 'Rallio',
};

const PROMPTS = [
  { id: 'calendar', label: 'Calendar', message: 'How do I check and edit the content calendar?' },
  { id: 'posts', label: 'Posts', message: 'How do I create and schedule a post?' },
  { id: 'reviews', label: 'Reviews', message: 'How do I manage reviews?' },
  { id: 'inbox', label: 'Inbox', message: 'How do I manage my inbox?' },
] as const;

function supportContext(user: { id: string; role: string }): PageContext {
  return {
    product: 'rallio',
    module: 'support',
    page: { route: '/support', title: 'Rallio Support' },
    user: { id: user.id, role: user.role, locale: 'en-US' },
    state: { simulatedProfile: true, company: RALLIO_CUSTOMER.company },
    pageContent: [
      '# Rallio Support',
      '',
      'This assistant answers questions about the Rallio platform from the Rallio Help Center, and can connect the customer with the Rallio team.',
      '',
      'The customer is signed in through the host session. Do not ask them to re-identify.',
    ].join('\n'),
  };
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="shell agent-demo-shell rallio-skin">
      <header className="rallio-topbar">
        <a className="rallio-logo-link" href="https://www.rallio.com/" target="_blank" rel="noreferrer">
          <img className="rallio-logo" src={RALLIO_LOGO} alt="Rallio" width={132} height={36} />
        </a>
        <a className="rallio-nav-link" href={HELP_CENTER} target="_blank" rel="noreferrer">
          Help Center
        </a>
      </header>
      {children}
    </div>
  );
}

/** Hosted Rallio support page. The onboarding walkthrough stays on the local demo. */
export function AgentOnlyDemo() {
  const [voiceEnabled, setVoiceEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    document.title = 'Rallio Support';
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
      <Shell>
        <main className="rallio-layout">
          <p className="rallio-intro-hint">Loading assistant…</p>
        </main>
      </Shell>
    );
  }

  return <AgentOnlyDemoReady voiceEnabled={voiceEnabled} />;
}

function AgentOnlyDemoReady({ voiceEnabled }: { voiceEnabled: boolean }) {
  const [sessionUser, setSessionUser] = useState<{ id: string; role: string }>({ id: 'user_sim_rallio_1001', role: 'owner' });
  const [ready, setReady] = useState(false);
  const tokenRef = useRef('');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        clearHostSession();
        const session = await getHostSession(RALLIO_CUSTOMER);
        tokenRef.current = session.token;
        if (!cancelled) setSessionUser(session.user);
      } catch {
        /* the widget reports a missing session if the mint failed */
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const getHostToken = useCallback(async () => {
    if (!tokenRef.current) {
      const session = await getHostSession(RALLIO_CUSTOMER);
      tokenRef.current = session.token;
      setSessionUser(session.user);
    }
    return tokenRef.current;
  }, []);

  if (!ready) {
    return (
      <Shell>
        <main className="rallio-layout">
          <p className="rallio-intro-hint">Loading assistant…</p>
        </main>
      </Shell>
    );
  }

  return <DemoAgentSurface voiceEnabled={voiceEnabled} user={sessionUser} getHostToken={getHostToken} />;
}

function DemoAgentSurface({
  voiceEnabled,
  user,
  getHostToken,
}: {
  voiceEnabled: boolean;
  user: { id: string; role: string };
  getHostToken: () => Promise<string>;
}) {
  const agent = useCreateAgent({
    gatewayUrl,
    getHostToken,
    product: 'rallio',
    ui: {
      title: 'Rallio Support',
      subtitle: 'Help center and the Rallio team',
      greeting:
        "Hi — I can help with the Rallio platform, from posts and the calendar to reviews and your inbox. Ask here, or switch to voice.",
      launcherLabel: 'Ask Rallio',
      placeholder: 'Ask about Rallio…',
      accentColor: '#2584F2',
      theme: 'light',
      startOpen: true,
      voiceEnabled,
      multipleChats: false,
      teamName: 'the Rallio team',
      teamTabLabel: 'Team',
    },
  });

  const onSuggestion = (text: string) => {
    agent.open();
    void agent.sendMessage(text);
  };

  return (
    <PageContextProvider agent={agent} context={supportContext(user)}>
      <Shell>
        <main className="rallio-layout">
          <section className="rallio-intro">
            <h1 className="rallio-headline">Support for the Rallio platform</h1>
            <p className="rallio-lede">
              Ask about posts, the calendar, reviews, and your inbox. Switch to voice when you would rather talk, or reach the team from the chat.
            </p>
            <div className="agent-demo-chips" role="group" aria-label="Try a question">
              {PROMPTS.map(({ id, label, message }) => (
                <button key={id} type="button" className="agent-demo-chip" onClick={() => onSuggestion(message)}>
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
          <a href={HELP_CENTER} target="_blank" rel="noreferrer">
            Rallio Help Center
          </a>
          <a href="https://www.rallio.com/" target="_blank" rel="noreferrer">
            rallio.com
          </a>
        </footer>
      </Shell>
    </PageContextProvider>
  );
}
