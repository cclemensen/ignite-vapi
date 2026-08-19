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
 * Creates one agent for the lifetime of the component. Cleanup cancels in-flight
 * work rather than destroying the agent, because StrictMode's probe unmount would
 * otherwise leave a permanently dead agent behind. Vanilla hosts call `destroy()`.
 */
export function useCreateAgent(options: CreateAgentOptions): Agent {
  const agentRef = useRef<Agent | null>(null);
  agentRef.current ??= createAgent(options);
  const agent = agentRef.current;

  useEffect(() => () => agent.cancel(), [agent]);
  return agent;
}

export function useAgent(): Agent {
  const agent = useContext(AgentContext);
  if (!agent) throw new Error('useAgent must be used inside <PageContextProvider>');
  return agent;
}

/** Subscribes to agent state for custom UIs (the built-in widget manages its own). */
export function useAgentState(agent?: Agent): AgentState {
  const resolved = agent ?? useAgent();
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
  if (!agent && !options) throw new Error('<PageContextProvider> needs either an `agent` or `options`');

  const owned = agent ?? useCreateAgent(options!);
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
  const resolved = agent ?? useAgent();
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hostRef.current) return undefined;
    return resolved.mountWidget(hostRef.current);
  }, [resolved]);

  return <div ref={hostRef} className={className} />;
}

export type { Agent, AgentState, CreateAgentOptions } from '../types.js';
export type { PageContext } from '@ignite/agent-contract';
