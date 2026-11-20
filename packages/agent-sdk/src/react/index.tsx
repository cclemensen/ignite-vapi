import { contextFingerprint, type PageContext } from '@ignite/agent-contract';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createAgent } from '../agent.js';
import type { Agent, AgentState, CreateAgentOptions } from '../types.js';

const AgentContext = createContext<Agent | null>(null);

/**
 * Creates one agent for the lifetime of the component when `options` is given.
 * Cleanup cancels in-flight work rather than destroying the agent, because
 * StrictMode's probe unmount would otherwise leave a permanently dead agent behind.
 */
function useOwnedAgent(options: CreateAgentOptions | undefined): Agent | null {
  const agentRef = useRef<Agent | null>(null);
  if (options) agentRef.current ??= createAgent(options);
  const agent = agentRef.current;

  useEffect(() => (agent ? () => agent.cancel() : undefined), [agent]);
  return agent;
}

/** Creates one agent for the lifetime of the component. Vanilla hosts call `destroy()` themselves. */
export function useCreateAgent(options: CreateAgentOptions): Agent {
  return useOwnedAgent(options)!;
}

/** The explicit agent if given, else the nearest provider's. Hooks run unconditionally. */
function useResolvedAgent(agent: Agent | undefined, caller: string): Agent {
  const fromContext = useContext(AgentContext);
  const resolved = agent ?? fromContext;
  if (!resolved) throw new Error(`${caller} needs an \`agent\` prop or a <PageContextProvider> ancestor`);
  return resolved;
}

export function useAgent(): Agent {
  return useResolvedAgent(undefined, 'useAgent');
}

/** Subscribes to agent state for custom UIs (the built-in widget manages its own). */
export function useAgentState(agent?: Agent): AgentState {
  const resolved = useResolvedAgent(agent, 'useAgentState');
  const [state, setState] = useState<AgentState>(() => resolved.getState());
  useEffect(() => resolved.on('state', setState), [resolved]);
  return state;
}

export interface PageContextProviderProps {
  /** Pass an existing agent, or `options` to have the provider own one. */
  agent?: Agent;
  options?: CreateAgentOptions;
  /** The host app's router/store mapped to the canonical contract. */
  context: PageContext;
  children?: ReactNode;
}

/**
 * The single integration point for a React host: map the router and session to
 * `PageContext`, render this, and the agent stays current as the page changes.
 */
export function PageContextProvider({ agent, options, context, children }: PageContextProviderProps) {
  const ownedAgent = useOwnedAgent(agent ? undefined : options);
  const owned = agent ?? ownedAgent;
  if (!owned) throw new Error('<PageContextProvider> needs either an `agent` or `options`');

  const fingerprint = useMemo(() => contextFingerprint(context), [context]);

  useEffect(() => {
    owned.setPageContext(context);
    // Fingerprint keeps re-renders with an equivalent context from re-pushing it.
  }, [owned, fingerprint]);

  return <AgentContext.Provider value={owned}>{children}</AgentContext.Provider>;
}

export interface AgentWidgetProps {
  agent?: Agent;
  className?: string;
}

/** Mounts the built-in chat widget. Renders nothing itself — the widget is fixed-position. */
export function AgentWidget({ agent, className }: AgentWidgetProps) {
  const resolved = useResolvedAgent(agent, '<AgentWidget>');
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hostRef.current) return undefined;
    return resolved.mountWidget(hostRef.current);
  }, [resolved]);

  return <div ref={hostRef} className={className} />;
}

export type { Agent, AgentState, CreateAgentOptions } from '../types.js';
export type { PageContext } from '@ignite/agent-contract';
