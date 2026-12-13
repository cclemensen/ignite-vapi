import type { KnowledgeSource, PageContext } from '@ignite/agent-contract';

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
  /**
   * Two tabs — Assistant and Team — so a customer can keep asking the AI while a
   * teammate works their issue. Default true. False = single thread: the chat
   * switches to the teammate on handoff and back when they close it.
   */
  teamLane?: boolean;
  /** "+ New chat" and a chat picker for separate assistant conversations. Default true. */
  multipleChats?: boolean;
  newChatLabel?: string;
  assistantTabLabel?: string;
  teamTabLabel?: string;
  /** Who the customer reaches in the Team tab, e.g. "the Rallio team". */
  teamName?: string;
  teamPlaceholder?: string;
  /** Shown in the Team tab before any conversation with the team. */
  teamGreeting?: string;
}

/** One assistant conversation in the chat picker. */
export interface AgentChatSummary {
  id: string;
  /** From the first message; empty until the customer writes. */
  title: string;
  messageCount: number;
  updatedAt: number;
}

/** The two conversations a widget can hold. */
export type AgentLane = 'assistant' | 'team';

export type AgentStatus = 'idle' | 'sending' | 'streaming' | 'voice-connecting' | 'voice-active' | 'escalated' | 'error';

export interface AgentMessage {
  id: string;
  /** `team` = a human teammate (Team tab). */
  role: 'user' | 'assistant' | 'system' | 'team';
  /** Teammate display name, for `team` messages. */
  author?: string;
  content: string;
  /** True while tokens are still arriving for this message. */
  streaming?: boolean;
  /** True for live voice transcript lines. */
  voice?: boolean;
  /** Help-center articles the answer drew on (assistant messages). */
  sources?: KnowledgeSource[];
  /** Added by the host widget (`addLocalMessage`), never sent to the Gateway. */
  local?: boolean;
  /** Free-form data a host widget attaches to its local messages. */
  meta?: Record<string, unknown>;
  at: number;
}

export interface SendMessageOptions {
  /** Shown in the transcript instead of `text` (e.g. a button label); `text` is what is sent. */
  display?: string;
}

export interface HandoffResult {
  delivered: boolean;
  message: string;
}

export interface AgentState {
  status: AgentStatus;
  sessionId?: string;
  /** The assistant chat on screen. */
  messages: AgentMessage[];
  /** All assistant chats, oldest first; `activeChatId` is the one in `messages`. */
  chats: AgentChatSummary[];
  activeChatId: string;
  /** The tab the customer is looking at. */
  lane: AgentLane;
  /** The Team conversation: customer messages, teammate replies, status notes. */
  teamMessages: AgentMessage[];
  /** A live thread with the team is open. */
  teamOpen: boolean;
  /** Teammate replies the customer hasn't seen (not on the Team tab, or widget closed). */
  teamUnread: number;
  /** Same as `teamOpen`; kept for hosts written against the single-thread widget. */
  escalated: boolean;
  error?: string;
  open: boolean;
  voiceActive: boolean;
  /** Shown while status is voice-connecting. */
  voiceStatusLabel?: string;
  /** True while the assistant is speaking on a live call. */
  voiceSpeaking: boolean;
  /** True when the customer's microphone is muted. */
  voiceMuted: boolean;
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
  /** Sends to the given tab's conversation (default: the tab on screen). */
  sendMessage(text: string, lane?: AgentLane, options?: SendMessageOptions): Promise<void>;
  /**
   * The customer agreed to share the conversation with the team: opens the
   * handoff without a model turn. Single-thread widgets then send to the team.
   */
  requestHandoff(): Promise<HandoffResult>;
  /** Adds a message only the widget shows (prompts, confirmations). Not sent anywhere. */
  addLocalMessage(role: AgentMessage['role'], content: string, meta?: Record<string, unknown>): AgentMessage;
  /** Removes a message by id (e.g. a local prompt the customer dismissed). */
  removeMessage(id: string): void;
  /** Shows the Assistant or Team tab. */
  setLane(lane: AgentLane): void;
  /** Starts a fresh assistant chat (reuses the current one if it is still empty). */
  newChat(): void;
  /** Shows another assistant chat. Ignored mid-reply or on a voice call. */
  switchChat(chatId: string): void;
  /** Renders the launcher + chat panel. Returns an unmount function. */
  mountWidget(target: HTMLElement): () => void;
  open(): void;
  close(): void;
  toggle(): void;
  getState(): AgentState;
  /** Drops the conversation and starts a fresh session on the next turn. */
  reset(): void;
  /** Ends the team thread (the teammate closed it), optionally with a closing note. */
  resumeAssistant(notice?: string): void;
  /** Aborts an in-flight turn and any pending context push. The agent stays usable. */
  cancel(): void;
  /** Starts a browser WebRTC voice call via Vapi (public JWT from Gateway). */
  startVoice(): Promise<void>;
  /** Ends the active voice call, if any. Also cancels a call that is still connecting. */
  stopVoice(): void;
  /** Mutes or unmutes the microphone on a live call. */
  toggleVoiceMute(): void;
  on<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>): () => void;
  off<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>): void;
  destroy(): void;
}

// Voice connects the browser to Vapi directly via a short-lived public JWT from the Gateway.
// Chat stays on the Gateway proxy path above.
