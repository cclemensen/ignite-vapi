import type { PageContext } from '@ignite/agent-contract';
import { AgentWidget, PageContextProvider, useCreateAgent } from '@ignite/agent-sdk/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DemoSupportPoller } from './DemoSupportPoller.js';
import { DeveloperPanel } from './DeveloperPanel.js';
import { KNOWLEDGE_SOURCES, fetchLoadedKnowledge, type LoadedKnowledge } from './knowledgeSources.js';
import { gatewayUrl } from './gatewayUrl.js';
import { clearHostSession, getHostSession, mintParamsFromProfile } from './hostSession.js';
import {
  DEFAULT_SIMULATED_PROFILE,
  SIMULATED_PRESETS,
  cloneProfile,
  normalizeProfile,
  serviceLabels,
  type SimulatedProfile,
} from './simulatedProfiles.js';

const RALLIO_LOGO = 'https://www.rallio.com/wp-content/uploads/2025/07/logoR-3-IV-B-white.svg';

const SUGGESTIONS = [
  { label: 'Help center', message: 'How do I submit a lead dispute?' },
  { label: 'Rallio platform', message: 'How do I create and schedule a social post in Rallio?' },
  { label: 'Talk to a person', message: 'I need to speak with someone on the support team.' },
  { label: 'Open a ticket', message: 'I need to open a support ticket for an issue on my account.' },
] as const;

function supportDemoContext(
  user: { id: string; role: string },
  profile: SimulatedProfile,
): PageContext {
  const brand = profile.brands[0] ?? '';
  return {
    product: 'onboarding',
    module: 'support-demo',
    page: { route: '/support', title: 'Rallio customer support' },
    user: { id: user.id, role: user.role, locale: 'en-US' },
    state: {
      simulatedProfile: true,
      company: profile.company,
      location: profile.location,
      services: serviceLabels(profile),
      ...(brand ? { brand } : {}),
      ...(profile.brands.length > 0 ? { brands: profile.brands } : {}),
    },
    pageContent: [
      '# Rallio customer support',
      '',
      'This assistant can: search synced knowledge bases, answer Rallio platform how-tos when documented, hand off to a human teammate, and route account-specific requests to create or track a ticket.',
      '',
      'The signed-in customer context was supplied by the host session (simulated in this demo). Do not ask the customer to re-identify unless accountId is missing.',
    ].join('\n'),
  };
}

function openDevFromQuery(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('dev') === '1';
  } catch {
    return false;
  }
}

/** Production Render host: Rallio-styled support demo (matches rallio.com marketing). */
export function AgentOnlyDemo() {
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

  return <AgentOnlyDemoReady voiceEnabled={voiceEnabled} />;
}

function AgentOnlyDemoReady({ voiceEnabled }: { voiceEnabled: boolean }) {
  const [panelOpen, setPanelOpen] = useState(() => openDevFromQuery());
  const [draft, setDraft] = useState<SimulatedProfile>(() => cloneProfile(DEFAULT_SIMULATED_PROFILE));
  const [applied, setApplied] = useState<SimulatedProfile>(() => cloneProfile(DEFAULT_SIMULATED_PROFILE));
  const [sessionUser, setSessionUser] = useState<{ id: string; role: string }>({
    id: `user_${DEFAULT_SIMULATED_PROFILE.accountId}`,
    role: 'owner',
  });
  const [ready, setReady] = useState(false);
  const [applying, setApplying] = useState(false);
  const [agentEpoch, setAgentEpoch] = useState(0);
  const tokenRef = useRef<string>('');
  const [loadedKnowledge, setLoadedKnowledge] = useState<LoadedKnowledge | null>(null);

  useEffect(() => {
    void fetchLoadedKnowledge().then(setLoadedKnowledge);
  }, []);

  const mintForProfile = useCallback(async (profile: SimulatedProfile) => {
    clearHostSession();
    const session = await getHostSession(mintParamsFromProfile(profile));
    tokenRef.current = session.token;
    setSessionUser(session.user);
    return session;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await mintForProfile(DEFAULT_SIMULATED_PROFILE);
        if (!cancelled) setReady(true);
      } catch {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mintForProfile]);

  const getHostToken = useCallback(async () => {
    if (!tokenRef.current) {
      const session = await getHostSession(mintParamsFromProfile(applied));
      tokenRef.current = session.token;
    }
    return tokenRef.current;
  }, [applied]);

  const context = useMemo(() => supportDemoContext(sessionUser, applied), [sessionUser, applied]);

  const onSelectPreset = (presetId: string) => {
    const preset = SIMULATED_PRESETS.find((item) => item.presetId === presetId);
    if (preset) setDraft(cloneProfile(preset));
  };

  const onResetDraft = () => setDraft(cloneProfile(applied));

  const applyProfile = async (profile: SimulatedProfile) => {
    const draftProfile = normalizeProfile(profile);
    setApplying(true);
    try {
      const session = await mintForProfile(draftProfile);
      const next = { ...draftProfile, accountId: session.user.accountId ?? draftProfile.accountId };
      setDraft(cloneProfile(next));
      setApplied(cloneProfile(next));
      setAgentEpoch((value) => value + 1);
    } finally {
      setApplying(false);
    }
  };

  const onApply = () => applyProfile(draft);

  const onSelectKnowledgeSource = (sourceId: string) => {
    const source = KNOWLEDGE_SOURCES.find((item) => item.id === sourceId);
    const preset = source && SIMULATED_PRESETS.find((item) => item.presetId === source.presetId);
    if (preset) void applyProfile(cloneProfile(preset));
  };

  if (!ready) {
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

  return (
    <DemoAgentSurface
      key={agentEpoch}
      voiceEnabled={voiceEnabled}
      context={context}
      getHostToken={getHostToken}
      panelOpen={panelOpen}
      onOpenChange={setPanelOpen}
      draft={draft}
      applied={applied}
      applying={applying}
      onDraftChange={setDraft}
      onSelectPreset={onSelectPreset}
      onApply={() => void onApply()}
      onResetDraft={onResetDraft}
      onSelectKnowledgeSource={onSelectKnowledgeSource}
      loadedKnowledge={loadedKnowledge}
    />
  );
}

function DemoAgentSurface({
  voiceEnabled,
  context,
  getHostToken,
  panelOpen,
  onOpenChange,
  draft,
  applied,
  applying,
  onDraftChange,
  onSelectPreset,
  onApply,
  onResetDraft,
  onSelectKnowledgeSource,
  loadedKnowledge,
}: {
  voiceEnabled: boolean;
  context: PageContext;
  getHostToken: () => Promise<string>;
  panelOpen: boolean;
  onOpenChange: (open: boolean) => void;
  draft: SimulatedProfile;
  applied: SimulatedProfile;
  applying: boolean;
  onDraftChange: (next: SimulatedProfile) => void;
  onSelectPreset: (presetId: string) => void;
  onApply: () => void;
  onResetDraft: () => void;
  onSelectKnowledgeSource: (sourceId: string) => void;
  loadedKnowledge: LoadedKnowledge | null;
}) {
  const agent = useCreateAgent({
    gatewayUrl,
    getHostToken,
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
          <DeveloperPanel
            open={panelOpen}
            onOpenChange={onOpenChange}
            draft={draft}
            applied={applied}
            applying={applying}
            onDraftChange={onDraftChange}
            onSelectPreset={onSelectPreset}
            onApply={onApply}
            onResetDraft={onResetDraft}
            onSelectKnowledgeSource={onSelectKnowledgeSource}
            loadedKnowledge={loadedKnowledge}
          />
        </footer>

        <DemoSupportPoller />
      </div>
    </PageContextProvider>
  );
}
