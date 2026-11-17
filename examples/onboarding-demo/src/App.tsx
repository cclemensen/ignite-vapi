import type { PageContext } from '@ignite/agent-contract';
import { AgentWidget, PageContextProvider, useCreateAgent } from '@ignite/agent-sdk/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DemoSupportPoller } from './DemoSupportPoller.js';
import { EmbedGuide } from './EmbedGuide.js';
import { ExamplePage } from './ExamplePage.js';
import { getHostSession } from './hostSession.js';
import { Overview } from './Overview.js';
import { TeamInbox } from './TeamInbox.js';
import { V1Mvp } from './V1Mvp.js';
import { AgentOnlyDemo } from './AgentOnlyDemo.js';
import { V2Harvest } from './V2Harvest.js';
import {
  PAGES,
  embedContext,
  overviewContext,
  pageForRoute,
  toPageContext,
  v1Context,
  v2Context,
} from './pages.js';

declare const __GATEWAY_URL__: string;
declare const __AGENT_ONLY_DEMO__: boolean;

/** Same-origin when the demo is served by the Gateway (Render all-in-one); split locally via VITE_GATEWAY_URL. */
const gatewayUrl = __GATEWAY_URL__ || window.location.origin;

interface AppProps {
  user: { id: string; role: string };
}

type Tab = 'overview' | 'v1' | 'v2' | 'embed' | 'example';

const TABS: Array<{ id: Tab; label: string; hash: string }> = [
  { id: 'overview', label: 'Overview', hash: 'overview' },
  { id: 'v1', label: 'V1: MVP', hash: 'v1' },
  { id: 'v2', label: 'V2: Full Client Context', hash: 'v2' },
  { id: 'embed', label: 'Embed', hash: 'embed' },
  { id: 'example', label: 'Example page', hash: 'example' },
];

interface HashState {
  view: 'app' | 'team-inbox';
  tab: Tab;
  exampleRoute: string;
}

function parseHash(): HashState {
  const raw = window.location.hash.slice(1).replace(/^\//, '');

  if (raw === 'team-inbox') {
    return { view: 'team-inbox', tab: 'overview', exampleRoute: PAGES[0]!.route };
  }

  const base = { view: 'app' as const, tab: 'overview' as Tab, exampleRoute: PAGES[0]!.route };

  if (!raw || raw === 'overview') return { ...base, tab: 'overview' };
  if (raw === 'v1' || raw === 'mvp') return { ...base, tab: 'v1' };
  if (raw === 'v2' || raw === 'harvest' || raw === 'client-context') return { ...base, tab: 'v2' };
  if (raw === 'embed') return { ...base, tab: 'embed' };

  if (raw.startsWith('example')) {
    const suffix = raw.slice('example'.length).replace(/^\/?/, '');
    if (!suffix) return { ...base, tab: 'example' };
    const route = suffix.startsWith('/') ? suffix : `/${suffix}`;
    const matched = PAGES.find((p) => p.route === route || p.route.endsWith(route));
    return { ...base, tab: 'example', exampleRoute: matched?.route ?? PAGES[0]!.route };
  }

  // Legacy walkthrough hashes (#/onboarding/…)
  if (raw.startsWith('onboarding')) {
    const route = raw.startsWith('/') ? raw : `/${raw}`;
    const matched = PAGES.find((p) => p.route === route);
    if (matched) return { ...base, tab: 'example', exampleRoute: matched.route };
  }

  return base;
}

function hashFor(tab: Tab, exampleRoute: string): string {
  if (tab === 'overview') return '#overview';
  if (tab === 'v1') return '#v1';
  if (tab === 'v2') return '#v2';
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
  if (tab === 'v1') return v1Context(user);
  if (tab === 'v2') return v2Context(user);
  if (tab === 'embed') return embedContext(user);
  return toPageContext(pageForRoute(exampleRoute), user);
}

export default function App({ user }: AppProps) {
  if (__AGENT_ONLY_DEMO__) {
    return <AgentOnlyDemo user={user} />;
  }
  return <WalkthroughDemo user={user} />;
}

function WalkthroughDemo({ user }: AppProps) {
  const [{ view, tab, exampleRoute }, setTab, navigateExample] = useDemoRouting();
  const [events, setEvents] = useState<string[]>([]);

  const page = pageForRoute(exampleRoute);
  const context = useMemo(() => contextForTab(tab, exampleRoute, user), [tab, exampleRoute, user]);

  const agent = useCreateAgent({
    gatewayUrl,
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

  useEffect(() => {
    if (!window.location.hash) window.location.hash = 'overview';
  }, []);

  if (view === 'team-inbox') {
    return (
      <div className="shell">
        <TeamInbox />
      </div>
    );
  }

  return (
    <PageContextProvider agent={agent} context={context}>
      <div className="shell">
        <header className="topbar">
          <span className="brand">Ignite AgentKit</span>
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
        </header>

        {tab === 'overview' ? (
          <div className="body body-single">
            <Overview />
          </div>
        ) : null}

        {tab === 'v1' ? (
          <div className="body body-single">
            <V1Mvp />
          </div>
        ) : null}

        {tab === 'v2' ? (
          <div className="body body-single">
            <V2Harvest />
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
        <DemoSupportPoller />
        <footer className="demo-footer">
          <a href="#team-inbox">Team inbox (demo)</a>
        </footer>
      </div>
    </PageContextProvider>
  );
}
