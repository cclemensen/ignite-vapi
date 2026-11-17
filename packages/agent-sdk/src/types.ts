import type { PageContext } from '@ignite/agent-contract';

export interface CreateAgentOptions {
  /** Base URL of the AgentKit Gateway, e.g. https://gateway.example.com */
  gatewayUrl: string;
  /** Returns the host app's current session JWT. Called per request, so rotation works. */
  getHostToken: () => string | null | undefined | Promise<string | null | undefined>;
  product: string;
  /** Collapses bursts of route/state changes before committing context. */
  contextDebounceMs?: number;
  ui?: AgentUiOptions;
}

export interface AgentUiOptions {
  title?: string;
  subtitle?: string;
  greeting?: string;
  launcherLabel?: string;
  placeholder?: string;
  /** Any CSS color; the widget derives its accents from it. */
  accentColor?: string;
  /** Defaults to 'light' — a widget should match its host app, not the OS. */
  theme?: 'light' | 'dark' | 'auto';
  startOpen?: boolean;
  /** When false, hides the mic control and voice call UI (chat-only embeds). */
  voiceEnabled?: boolean;
}

export type AgentStatus = 'idle' | 'sending' | 'streaming' | 'voice-connecting' | 'voice-active' | 'escalated' | 'error';

export interface AgentMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** True while tokens are still arriving for this message. */
  streaming?: boolean;
  /** True for live voice transcript lines. */
  voice?: boolean;
  at: number;
}

export interface AgentState {
  status: AgentStatus;
  sessionId?: string;
  messages: AgentMessage[];
  escalated: boolean;
  error?: string;
  open: boolean;
  voiceActive: boolean;
  /** Shown in the voice bar while status is voice-connecting. */
  voiceStatusLabel?: string;
}

export interface AgentEventMap {
  state: AgentState;
  message: AgentMessage;
  escalated: { sessionId?: string; message?: string };
  error: { message: string; cause?: unknown };
  context: PageContext;
  open: undefined;
  close: undefined;
}

export type AgentEventName = keyof AgentEventMap;
export type AgentEventHandler<E extends AgentEventName> = (payload: AgentEventMap[E]) => void;

export interface Agent {
  /** Call on mount and on every route/state change. */
  setPageContext(context: PageContext): void;
  getPageContext(): PageContext | undefined;
  sendMessage(text: string): Promise<void>;
  /** Renders the launcher + chat panel. Returns an unmount function. */
  mountWidget(target: HTMLElement): () => void;
  open(): void;
  close(): void;
  toggle(): void;
  getState(): AgentState;
  /** Drops the conversation and starts a fresh session on the next turn. */
  reset(): void;
  /** Ends the human-handoff state (the teammate closed the conversation); the assistant answers again. */
  resumeAssistant(notice?: string): void;
  /** Aborts an in-flight turn and any pending context push. The agent stays usable. */
  cancel(): void;
  /** Starts a browser WebRTC voice call via Vapi (public JWT from Gateway). */
  startVoice(): Promise<void>;
  /** Ends the active voice call, if any. */
  stopVoice(): void;
  on<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>): () => void;
  off<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>): void;
  destroy(): void;
}

// Voice connects the browser to Vapi directly via a short-lived public JWT from the Gateway.
// Chat stays on the Gateway proxy path above.
