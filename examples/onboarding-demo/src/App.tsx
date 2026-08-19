import type { PageContext } from '@ignite/agent-contract';
import { AgentWidget, PageContextProvider, useCreateAgent } from '@ignite/agent-sdk/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmbedGuide } from './EmbedGuide.js';
import { ExamplePage } from './ExamplePage.js';
import { getHostSession } from './hostSession.js';
import { Overview } from './Overview.js';
import {
  PAGES,
  embedContext,
  overviewContext,
  pageForRoute,
  toPageContext,
} from './pages.js';

declare const __GATEWAY_URL__: string;

interface AppProps {
  user: { id: string; role: string };
}

type Tab = 'overview' | 'embed' | 'example';

const TABS: Array<{ id: Tab; label: string; hash: string }> = [
  { id: 'overview', label: 'Overview', hash: 'overview' },
  { id: 'embed', label: 'Embed', hash: 'embed' },
  { id: 'example', label: 'Example page', hash: 'example' },
];

interface HashState {
  tab: Tab;
  exampleRoute: string;
}

function parseHash(): HashState {
  const raw = window.location.hash.slice(1).replace(/^\//, '');

  if (!raw || raw === 'overview') return { tab: 'overview', exampleRoute: PAGES[0]!.route };
  if (raw === 'embed') return { tab: 'embed', exampleRoute: PAGES[0]!.route };

  if (raw.startsWith('example')) {
    const suffix = raw.slice('example'.length).replace(/^\/?/, '');
    if (!suffix) return { tab: 'example', exampleRoute: PAGES[0]!.route };
    const route = suffix.startsWith('/') ? suffix : `/${suffix}`;
    const matched = PAGES.find((p) => p.route === route || p.route.endsWith(route));
    return { tab: 'example', exampleRoute: matched?.route ?? PAGES[0]!.route };
  }

  // Legacy walkthrough hashes (#/onboarding/…)
  if (raw.startsWith('onboarding')) {
    const route = raw.startsWith('/') ? raw : `/${raw}`;
    const matched = PAGES.find((p) => p.route === route);
    if (matched) return { tab: 'example', exampleRoute: matched.route };
  }

  return { tab: 'overview', exampleRoute: PAGES[0]!.route };
}

function hashFor(tab: Tab, exampleRoute: string): string {
  if (tab === 'overview') return '#overview';
  if (tab === 'embed') return '#embed';
  const step = exampleRoute.replace(/^\//, '');
  return step === PAGES[0]!.route.replace(/^\//, '') ? '#example' : `#example/${step}`;
}

/** Hash routing keeps the demo dependency-free; a real host uses its own router. */
function useDemoRouting(): [HashState, (tab: Tab, exampleRoute?: string) => void, (route: string) => void] {
  const [state, setState] = useState<HashState>(() => parseHash());

  useEffect(() => {
    const onHashChange = () => setState(parseHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const setTab = useCallback((tab: Tab, exampleRoute?: string) => {
    const route = exampleRoute ?? state.exampleRoute;
    window.location.hash = hashFor(tab, route).slice(1);
  }, [state.exampleRoute]);

  const navigateExample = useCallback((route: string) => {
    window.location.hash = hashFor('example', route).slice(1);
  }, []);

  return [state, setTab, navigateExample];
}

function contextForTab(tab: Tab, exampleRoute: string, user: { id: string; role: string }): PageContext {
  if (tab === 'overview') return overviewContext(user);
  if (tab === 'embed') return embedContext(user);
  return toPageContext(pageForRoute(exampleRoute), user);
}

export default function App({ user }: AppProps) {
  const [{ tab, exampleRoute }, setTab, navigateExample] = useDemoRouting();
  const [events, setEvents] = useState<string[]>([]);

  const page = pageForRoute(exampleRoute);
  const context = useMemo(() => contextForTab(tab, exampleRoute, user), [tab, exampleRoute, user]);

  const agent = useCreateAgent({
    gatewayUrl: __GATEWAY_URL__,
    getHostToken: async () => (await getHostSession()).token,
    product: 'onboarding',
    ui: {
      title: 'Onboarding assistant',
      subtitle: 'Knows which step you’re on',
      accentColor: '#4338ca',
    },
  });

  useEffect(() => {
    const log = (line: string) => setEvents((prev) => [`${new Date().toLocaleTimeString()} — ${line}`, ...prev].slice(0, 8));
    const offEscalated = agent.on('escalated', (payload) => log(`escalated (session ${payload.sessionId ?? 'n/a'})`));
    const offError = agent.on('error', (payload) => log(`error: ${payload.message}`));
    const offContext = agent.on('context', (ctx) => {
      const where = ctx.flow?.step ? `${ctx.page.route} (step ${ctx.flow.step})` : ctx.page.route;
      log(`context → ${where}`);
    });
    return () => {
      offEscalated();
      offError();
      offContext();
    };
  }, [agent]);

  // Normalise empty hash to #overview on first load.
  useEffect(() => {
    if (!window.location.hash) window.location.hash = 'overview';
  }, []);

  return (
    <PageContextProvider agent={agent} context={context}>
      <div className="shell">
        <header className="topbar">
          <span className="brand">Ignite Onboarding</span>
          <nav className="tabs" role="tablist" aria-label="Demo view">
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                className={tab === item.id ? 'tab tab-active' : 'tab'}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <span className="who">
            {user.id} · {user.role}
          </span>
        </header>

        {tab === 'overview' ? (
          <div className="body body-single">
            <Overview />
          </div>
        ) : null}

        {tab === 'embed' ? (
          <div className="body body-single">
            <EmbedGuide />
          </div>
        ) : null}

        {tab === 'example' ? (
          <ExamplePage
            page={page}
            context={context}
            events={events}
            onNavigate={navigateExample}
          />
        ) : null}

        <AgentWidget />
      </div>
    </PageContextProvider>
  );
}
