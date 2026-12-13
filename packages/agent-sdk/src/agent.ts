import {
  DEFAULT_THREAD_ID,
  contextFingerprint,
  renderContextDelta,
  type HandoffResponse,
  type KnowledgeSource,
  type PageContext,
} from '@ignite/agent-contract';
import { Emitter } from './emitter.js';
import { GatewayError, streamChat } from './transport.js';
import { bootVoiceSession, linkVoiceCall, type VoiceClient } from './voice.js';
import { mountWidget } from './widget.js';
import { parseVapiVoiceMessages } from './voice-messages.js';
import type {
  Agent,
  AgentEventHandler,
  AgentEventName,
  AgentLane,
  AgentMessage,
  AgentState,
  CreateAgentOptions,
  HandoffResult,
} from './types.js';

const DEFAULT_DEBOUNCE_MS = 250;
const TEAM_POLL_MS = 3000;
/** Assistant chats kept in the widget (the Gateway keeps up to 10 per session). */
const MAX_CHATS = 8;
const CHAT_TITLE_CHARS = 40;

interface SupportMessage {
  text: string;
  at: number;
  kind?: 'message' | 'closed';
  author?: string;
}

let messageSeq = 0;
const nextId = (prefix: string): string => `${prefix}_${Date.now().toString(36)}_${(messageSeq += 1)}`;

export function createAgent(options: CreateAgentOptions): Agent {
  if (!options.gatewayUrl) throw new Error('[agentkit] gatewayUrl is required');
  if (!options.product) throw new Error('[agentkit] product is required');

  const emitter = new Emitter();
  const debounceMs = options.contextDebounceMs ?? DEFAULT_DEBOUNCE_MS;

  let committedContext: PageContext | undefined;
  let pendingContext: PageContext | undefined;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let inFlight: AbortController | undefined;
  let destroyed = false;
  let vapiClient: VoiceClient | undefined;
  /** Bumped on stop/reset so an in-flight start cannot revive a cancelled call. */
  let voiceEpoch = 0;
  let voiceFingerprint: string | undefined;
  let voiceTranscriptIds: { user?: string; assistant?: string } = {};
  let voiceContextUnsub: (() => void) | undefined;

  const lanesEnabled = options.ui?.teamLane !== false;
  const teamName = options.ui?.teamName ?? 'the support team';
  const gatewayBase = options.gatewayUrl.replace(/\/$/, '');
  let teamPollTimer: ReturnType<typeof setInterval> | undefined;
  const multipleChats = options.ui?.multipleChats !== false;
  /** Messages of the chats not on screen; the active chat's live in `state.messages`. */
  const parkedChats = new Map<string, AgentMessage[]>();

  const state: AgentState = {
    status: 'idle',
    messages: [],
    chats: [{ id: DEFAULT_THREAD_ID, title: '', messageCount: 0, updatedAt: Date.now() }],
    activeChatId: DEFAULT_THREAD_ID,
    lane: 'assistant',
    teamMessages: [],
    teamOpen: false,
    teamUnread: 0,
    escalated: false,
    open: options.ui?.startOpen ?? false,
    voiceActive: false,
    voiceSpeaking: false,
    voiceMuted: false,
  };

  /** Keeps the active chat's summary (title, count) in step with its messages. */
  const syncActiveChat = () => {
    const chat = state.chats.find((c) => c.id === state.activeChatId);
    if (!chat) return;
    if (chat.messageCount !== state.messages.length) chat.updatedAt = Date.now();
    chat.messageCount = state.messages.length;
    if (!chat.title) {
      const first = state.messages.find((m) => m.role === 'user')?.content.trim();
      if (first) chat.title = first.length > CHAT_TITLE_CHARS ? `${first.slice(0, CHAT_TITLE_CHARS - 1)}…` : first;
    }
  };

  const snapshot = (): AgentState => ({
    ...state,
    messages: [...state.messages],
    teamMessages: [...state.teamMessages],
    chats: state.chats.map((c) => ({ ...c })),
  });

  const publish = () => {
    syncActiveChat();
    emitter.emit('state', snapshot());
  };

  const chatBusy = () =>
    state.status === 'sending' || state.status === 'streaming' || state.voiceActive || state.status === 'voice-connecting';

  const showChat = (chatId: string) => {
    parkedChats.set(state.activeChatId, state.messages);
    state.messages = parkedChats.get(chatId) ?? [];
    parkedChats.delete(chatId);
    state.activeChatId = chatId;
    state.lane = 'assistant';
    if (state.status === 'error') state.status = 'idle';
    state.error = undefined;
  };

  const addMessage = (role: AgentMessage['role'], content: string, streaming = false): AgentMessage => {
    const message: AgentMessage = { id: nextId(role), role, content, at: Date.now(), ...(streaming ? { streaming } : {}) };
    state.messages.push(message);
    emitter.emit('message', message);
    publish();
    return message;
  };

  /**
   * Team-thread messages: their own tab when lanes are on, otherwise inline in
   * the single conversation (legacy handoff widget).
   */
  const addTeamMessage = (role: 'user' | 'team' | 'system', content: string, author?: string): AgentMessage => {
    if (!lanesEnabled) {
      const message = addMessage(role, content);
      if (author) message.author = author;
      return message;
    }
    const message: AgentMessage = { id: nextId(`team_${role}`), role, content, at: Date.now(), ...(author ? { author } : {}) };
    state.teamMessages.push(message);
    if (role !== 'user' && (state.lane !== 'team' || !state.open)) state.teamUnread += 1;
    emitter.emit('message', message);
    publish();
    return message;
  };

  const stopTeamPolling = () => {
    if (teamPollTimer) clearInterval(teamPollTimer);
    teamPollTimer = undefined;
  };

  const closeTeam = (notice?: string) => {
    stopTeamPolling();
    const wasOpen = state.teamOpen;
    state.teamOpen = false;
    state.escalated = false;
    if (state.status === 'escalated') state.status = 'idle';
    if (notice?.trim()) addTeamMessage('system', notice.trim());
    else if (wasOpen) publish();
  };

  /** Teammate replies come from the Gateway's per-session mailbox (Intercom relay or demo inbox). */
  const pollTeam = async () => {
    const sessionId = state.sessionId;
    if (!sessionId || destroyed) return;
    let token: string | null | undefined;
    try {
      token = await options.getHostToken();
    } catch {
      return;
    }
    if (!token) return;
    let response: Response;
    try {
      response = await fetch(`${gatewayBase}/v1/sessions/${encodeURIComponent(sessionId)}/support-messages`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      return; // best effort — try again next tick
    }
    if (response.status === 404) {
      stopTeamPolling(); // no relay on this Gateway, or the session expired
      return;
    }
    if (!response.ok || sessionId !== state.sessionId) return;
    const body = (await response.json().catch(() => ({}))) as { messages?: SupportMessage[]; handoffOpen?: boolean };
    // A handoff opened outside this chat stream (e.g. during a voice call).
    if (body.handoffOpen && !state.teamOpen) openTeam();
    for (const message of body.messages ?? []) {
      if (message.kind === 'closed') closeTeam(message.text);
      else addTeamMessage('team', message.text, message.author);
    }
  };

  const startTeamPolling = () => {
    if (teamPollTimer || destroyed) return;
    teamPollTimer = setInterval(() => void pollTeam(), TEAM_POLL_MS);
    void pollTeam();
  };

  function openTeam(message?: string) {
    if (!state.teamOpen) {
      state.teamOpen = true;
      state.escalated = true;
      if (lanesEnabled) addTeamMessage('system', `You're connected with ${teamName}. A teammate will reply here.`);
      else if (message?.trim()) addMessage('system', message.trim());
      else publish();
      emitter.emit('escalated', {
        ...(state.sessionId ? { sessionId: state.sessionId } : {}),
        ...(message ? { message } : {}),
      });
    }
    startTeamPolling();
  }

  const commitContext = () => {
    if (!pendingContext) return;
    const changed = !committedContext || contextFingerprint(committedContext) !== contextFingerprint(pendingContext);
    committedContext = pendingContext;
    pendingContext = undefined;
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = undefined;
    }
    if (changed) emitter.emit('context', committedContext);
  };

  let turnFailed = false;
  const failWith = (message: string, cause?: unknown) => {
    turnFailed = true;
    if (!state.voiceActive) state.status = 'error';
    state.error = message;
    emitter.emit('error', { message, ...(cause !== undefined ? { cause } : {}) });
    publish();
  };

  const teardownVoice = () => {
    voiceContextUnsub?.();
    voiceContextUnsub = undefined;
    vapiClient?.removeAllListeners();
    vapiClient = undefined;
    voiceFingerprint = undefined;
    voiceTranscriptIds = {};
    state.voiceActive = false;
    state.voiceSpeaking = false;
    state.voiceMuted = false;
    state.voiceStatusLabel = undefined;
    if (state.status === 'voice-connecting' || state.status === 'voice-active') {
      state.status = 'idle';
    }
  };

  const pushVoiceContextDelta = (ctx: PageContext) => {
    if (!vapiClient || !voiceFingerprint) return;
    const fingerprint = contextFingerprint(ctx);
    if (fingerprint === voiceFingerprint) return;
    voiceFingerprint = fingerprint;
    const delta = renderContextDelta(ctx);
    vapiClient.send({
      type: 'add-message',
      message: { role: 'system', content: delta },
      triggerResponseEnabled: false,
    });
  };

  const upsertVoiceTranscript = (role: 'user' | 'assistant', text: string, partial: boolean) => {
    let existingId = voiceTranscriptIds[role];
    const existing = existingId ? state.messages.find((m) => m.id === existingId) : undefined;

    // New utterance after the previous one finalized — start a fresh bubble.
    if (partial && existing && !existing.streaming && existing.content.trim() !== text.trim()) {
      existingId = undefined;
      voiceTranscriptIds[role] = undefined;
    }

    if (existingId && existing) {
      if (existing.content === text && !partial) return;
      existing.content = text;
      existing.streaming = partial;
      publish();
      voiceTranscriptIds[role] = existing.id;
      return;
    }

    if (!text.trim()) return;
    const message = addMessage(role, text, partial);
    message.voice = true;
    voiceTranscriptIds[role] = message.id;
  };

  const VOICE_PROGRESS_LABELS: Record<string, string> = {
    'request-start': 'Starting call…',
    'web-call-creation': 'Creating call…',
    'daily-call-object-creation': 'Preparing audio…',
    'daily-call-join': 'Joining call — allow mic if prompted…',
    'video-recording-setup': 'Almost ready…',
    'audio-observer-setup': 'Almost ready…',
    'audio-processing-setup': 'Setting up microphone…',
  };

  const markVoiceLive = () => {
    state.voiceActive = true;
    state.status = 'voice-active';
    state.voiceStatusLabel = undefined;
    publish();
  };

  const handleVoiceMessage = (raw: unknown) => {
    // The parser already drops empty and non-text payloads.
    for (const line of parseVapiVoiceMessages(raw)) {
      upsertVoiceTranscript(line.role, line.text, line.partial);
    }
  };

  const agent: Agent = {
    setPageContext(context) {
      if (destroyed) return;
      pendingContext = { ...context, product: options.product };
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(commitContext, debounceMs);
    },

    getPageContext() {
      return pendingContext ?? committedContext;
    },

    async sendMessage(text, laneArg, sendOptions) {
      const trimmed = text.trim();
      if (!trimmed || destroyed) return;
      const shown = sendOptions?.display?.trim() || trimmed;
      // On a live call, typed text joins the call so voice and text stay one conversation.
      if (state.voiceActive && vapiClient && !state.escalated) {
        addMessage('user', shown);
        voiceTranscriptIds.user = undefined;
        vapiClient.send({ type: 'add-message', message: { role: 'user', content: trimmed }, triggerResponseEnabled: true });
        return;
      }
      if (state.voiceActive || state.status === 'voice-connecting') return;
      if (state.status === 'sending' || state.status === 'streaming') return;

      // Never send a turn against stale context: flush any debounced update first.
      commitContext();
      if (!committedContext) {
        failWith('The page context is not ready yet. Try again in a moment.');
        return;
      }

      let hostToken: string | null | undefined;
      try {
        hostToken = await options.getHostToken();
      } catch (error) {
        failWith('Could not read your session. Refresh the page and try again.', error);
        return;
      }
      if (!hostToken) {
        failWith('You need to be signed in to chat with the assistant.');
        return;
      }

      const lane: AgentLane = lanesEnabled ? (laneArg ?? state.lane) : 'assistant';
      // Single-thread widget: while a teammate has the chat, messages go to them.
      const toTeam = lanesEnabled ? lane === 'team' : state.escalated;

      if (toTeam) addTeamMessage('user', shown);
      else addMessage('user', shown);
      turnFailed = false;
      state.status = 'sending';
      state.error = undefined;
      publish();

      const assistant = toTeam ? undefined : addMessage('assistant', '', true);
      let relayed = false;
      let openedTeam = false;
      inFlight = new AbortController();

      try {
        for await (const chunk of streamChat({
          gatewayUrl: options.gatewayUrl,
          hostToken,
          body: {
            product: options.product,
            message: trimmed,
            context: committedContext,
            ...(lanesEnabled ? { channel: lane } : toTeam ? { channel: 'team' as const } : {}),
            ...(multipleChats && !toTeam ? { threadId: state.activeChatId } : {}),
            ...(state.sessionId ? { sessionId: state.sessionId } : {}),
          },
          signal: inFlight.signal,
        })) {
          if (chunk.sessionId) state.sessionId = chunk.sessionId;

          switch (chunk.type) {
            case 'token':
              if (chunk.data && assistant) {
                assistant.content += chunk.data;
                state.status = 'streaming';
                publish();
              }
              break;
            case 'escalated':
              openedTeam = true;
              openTeam(chunk.data);
              break;
            case 'sources':
              if (assistant && chunk.data) {
                try {
                  const parsed = JSON.parse(chunk.data) as KnowledgeSource[];
                  if (Array.isArray(parsed)) assistant.sources = parsed.filter((x) => x && typeof x.url === 'string' && typeof x.title === 'string');
                } catch {
                  /* malformed frame: show the answer without sources */
                }
                publish();
              }
              break;
            case 'relayed':
              relayed = true;
              if (!lanesEnabled) state.escalated = true;
              startTeamPolling();
              break;
            case 'error':
              failWith(chunk.data ?? 'The assistant hit an error.');
              break;
            case 'done':
              break;
          }
        }

        if (assistant) {
          assistant.streaming = false;
          if (!assistant.content.trim()) {
            state.messages = state.messages.filter((m) => m.id !== assistant.id);
            if (!turnFailed && !relayed) failWith('The assistant did not respond. Please try again.');
          }
        } else if (!relayed && !openedTeam && !turnFailed) {
          failWith('Your message did not reach the team. Please try again.');
        }
        if (!turnFailed) {
          state.status = !lanesEnabled && state.escalated ? 'escalated' : 'idle';
        }
        publish();
      } catch (error) {
        if (assistant) {
          assistant.streaming = false;
          state.messages = state.messages.filter((m) => m.id !== assistant.id || m.content.trim().length > 0);
        }
        const message =
          error instanceof GatewayError
            ? error.message
            : (error as Error)?.name === 'AbortError'
              ? 'Message cancelled.'
              : 'Could not reach the assistant. Check your connection and try again.';
        failWith(message, error);
      } finally {
        inFlight = undefined;
      }
    },

    async requestHandoff(): Promise<HandoffResult> {
      const failed = (message: string): HandoffResult => {
        failWith(message);
        return { delivered: false, message };
      };
      if (destroyed) return { delivered: false, message: 'The assistant is closed.' };
      if (state.teamOpen) return { delivered: true, message: '' };
      commitContext();
      if (!committedContext) return failed('The page context is not ready yet. Try again in a moment.');
      let hostToken: string | null | undefined;
      try {
        hostToken = await options.getHostToken();
      } catch {
        hostToken = undefined;
      }
      if (!hostToken) return failed('You need to be signed in to contact support.');

      let body: Partial<HandoffResponse> = {};
      try {
        const response = await fetch(`${gatewayBase}/v1/handoff`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${hostToken}` },
          body: JSON.stringify({
            product: options.product,
            context: committedContext,
            ...(state.sessionId ? { sessionId: state.sessionId } : {}),
          }),
        });
        body = (await response.json().catch(() => ({}))) as Partial<HandoffResponse>;
        if (!response.ok) return failed(response.status === 401 ? 'Your session expired. Refresh the page and try again.' : 'Support is unavailable right now. Please try again.');
      } catch {
        return failed('Could not reach support. Check your connection and try again.');
      }
      if (body.sessionId) state.sessionId = body.sessionId;
      const message = body.message ?? '';
      if (!body.delivered) return failed(message || 'Support is unavailable right now. Please try again.');
      state.error = undefined;
      if (state.status === 'error') state.status = 'idle';
      openTeam(message);
      if (!lanesEnabled) state.status = 'escalated';
      publish();
      return { delivered: true, message };
    },

    addLocalMessage(role, content, meta) {
      const message = addMessage(role, content);
      message.local = true;
      if (meta) message.meta = meta;
      publish();
      return message;
    },

    removeMessage(id) {
      const before = state.messages.length;
      state.messages = state.messages.filter((m) => m.id !== id);
      if (state.messages.length !== before) publish();
    },

    setLane(lane) {
      if (!lanesEnabled || state.lane === lane) return;
      state.lane = lane;
      if (lane === 'team') state.teamUnread = 0;
      publish();
    },

    newChat() {
      if (destroyed || !multipleChats || chatBusy()) return;
      if (state.messages.length === 0) {
        if (state.lane !== 'assistant') {
          state.lane = 'assistant';
          publish();
        }
        return;
      }
      const id = `chat_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      state.chats.push({ id, title: '', messageCount: 0, updatedAt: Date.now() });
      showChat(id);
      // Keep the picker short: drop the least recently used other chat.
      if (state.chats.length > MAX_CHATS) {
        const oldest = state.chats.filter((c) => c.id !== id).sort((a, b) => a.updatedAt - b.updatedAt)[0]!;
        state.chats = state.chats.filter((c) => c.id !== oldest.id);
        parkedChats.delete(oldest.id);
      }
      publish();
    },

    switchChat(chatId) {
      if (destroyed || chatId === state.activeChatId || chatBusy()) return;
      if (!state.chats.some((c) => c.id === chatId)) return;
      showChat(chatId);
      publish();
    },

    mountWidget(target) {
      return mountWidget(agent, target, options.ui ?? {});
    },

    open() {
      if (state.open) return;
      state.open = true;
      if (state.lane === 'team') state.teamUnread = 0;
      emitter.emit('open', undefined);
      publish();
    },

    close() {
      if (!state.open) return;
      state.open = false;
      emitter.emit('close', undefined);
      publish();
    },

    toggle() {
      if (state.open) agent.close();
      else agent.open();
    },

    getState() {
      return snapshot();
    },

    cancel() {
      inFlight?.abort();
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = undefined;
      }
    },

    async startVoice() {
      if (destroyed || state.voiceActive || state.status === 'voice-connecting') return;
      if (state.status === 'sending' || state.status === 'streaming') return;
      const epoch = ++voiceEpoch;
      const stillThisCall = () => epoch === voiceEpoch && !destroyed;
      // Voice talks to the assistant, so show its tab.
      if (state.lane === 'team') {
        state.lane = 'assistant';
        publish();
      }

      commitContext();
      if (!committedContext) {
        failWith('The page context is not ready yet. Try again in a moment.');
        return;
      }

      let hostToken: string | null | undefined;
      try {
        hostToken = await options.getHostToken();
      } catch (error) {
        failWith('Could not read your session. Refresh the page and try again.', error);
        return;
      }
      if (!hostToken) {
        failWith('You need to be signed in to talk with the assistant.');
        return;
      }

      state.error = undefined;
      state.status = 'voice-connecting';
      state.voiceStatusLabel = 'Connecting…';
      publish();

      try {
        const boot = await bootVoiceSession({
          gatewayUrl: options.gatewayUrl,
          hostToken,
          product: options.product,
          context: committedContext,
          ...(state.sessionId ? { sessionId: state.sessionId } : {}),
        });

        if (!stillThisCall()) {
          teardownVoice();
          publish();
          return;
        }

        state.sessionId = boot.sessionId;
        vapiClient = boot.vapi;
        voiceFingerprint = contextFingerprint(committedContext);
        voiceTranscriptIds = {};

        vapiClient.on('message', handleVoiceMessage);
        vapiClient.on('speech-start', () => {
          if (!stillThisCall()) return;
          state.voiceSpeaking = true;
          publish();
        });
        vapiClient.on('speech-end', () => {
          if (!stillThisCall()) return;
          state.voiceSpeaking = false;
          publish();
        });
        vapiClient.on('audio', (player) => {
          player.volume = 1;
          void player.play().catch(() => {
            /* autoplay may need the mic-click gesture; ignore */
          });
        });
        vapiClient.on('call-start', () => {
          if (!stillThisCall()) return;
          markVoiceLive();
        });
        vapiClient.on('call-start-progress', (event) => {
          if (!stillThisCall() || state.status !== 'voice-connecting') return;
          state.voiceStatusLabel = VOICE_PROGRESS_LABELS[event.stage] ?? 'Connecting…';
          publish();
        });
        vapiClient.on('call-start-success', (event) => {
          if (!stillThisCall()) return;
          if (event.callId && state.sessionId) {
            void linkVoiceCall({
              gatewayUrl: options.gatewayUrl,
              hostToken: hostToken!,
              product: options.product,
              sessionId: state.sessionId,
              callId: event.callId,
            }).catch(() => {
              /* non-fatal — variableValues still carry session id */
            });
          }
          markVoiceLive();
        });
        vapiClient.on('call-end', () => {
          if (!stillThisCall()) return;
          teardownVoice();
          publish();
          // The agent may have handed off mid-call; pick up the team thread if so.
          void pollTeam();
        });
        vapiClient.on('call-start-failed', (event) => {
          if (!stillThisCall()) return;
          const message = event.error?.trim() || 'The voice call could not start. Try again or use chat.';
          teardownVoice();
          state.error = message;
          state.status = 'error';
          emitter.emit('error', { message, cause: event });
          publish();
        });
        vapiClient.on('error', (error) => {
          if (!stillThisCall()) return;
          const raw =
            typeof error === 'object' && error !== null && 'error' in error
              ? (error as { error?: { message?: string } }).error?.message
              : undefined;
          const message =
            raw ??
            (error instanceof Error ? error.message : undefined) ??
            'The voice call hit an error. Try again or use chat.';
          teardownVoice();
          state.error = message;
          state.status = 'error';
          emitter.emit('error', { message, cause: error });
          publish();
        });

        voiceContextUnsub = agent.on('context', (ctx) => pushVoiceContextDelta(ctx));

        if (boot.squadId) {
          await vapiClient.start(undefined, { variableValues: boot.variableValues }, boot.squadId);
        } else {
          await vapiClient.start(boot.assistantId, { variableValues: boot.variableValues });
        }
        if (!stillThisCall()) {
          void vapiClient.stop().catch(() => undefined);
          teardownVoice();
          publish();
          return;
        }
        if (state.status === 'voice-connecting') {
          markVoiceLive();
        }
      } catch (error) {
        if (!stillThisCall()) {
          teardownVoice();
          publish();
          return;
        }
        teardownVoice();
        const message =
          error instanceof GatewayError
            ? error.message
            : 'Could not start a voice call. Check your microphone and try again.';
        state.error = message;
        state.status = 'error';
        emitter.emit('error', { message, cause: error });
        publish();
      }
    },

    stopVoice() {
      voiceEpoch += 1;
      const client = vapiClient;
      const wasLive = state.voiceActive || state.status === 'voice-connecting';
      teardownVoice();
      if (wasLive) publish();
      if (client) void client.stop().catch(() => undefined);
    },

    toggleVoiceMute() {
      if (!vapiClient || !state.voiceActive) return;
      const next = !state.voiceMuted;
      vapiClient.setMuted(next);
      state.voiceMuted = next;
      publish();
    },

    reset() {
      voiceEpoch += 1;
      inFlight?.abort();
      if (vapiClient) void vapiClient.stop().catch(() => undefined);
      teardownVoice();
      stopTeamPolling();
      state.sessionId = undefined;
      state.messages = [];
      parkedChats.clear();
      state.chats = [{ id: DEFAULT_THREAD_ID, title: '', messageCount: 0, updatedAt: Date.now() }];
      state.activeChatId = DEFAULT_THREAD_ID;
      state.teamMessages = [];
      state.teamOpen = false;
      state.teamUnread = 0;
      state.lane = 'assistant';
      state.escalated = false;
      state.error = undefined;
      state.status = 'idle';
      publish();
    },

    resumeAssistant(notice?: string) {
      if (!state.teamOpen && !notice?.trim()) return;
      closeTeam(notice);
    },

    on<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>) {
      return emitter.on(event, handler);
    },

    off<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>) {
      emitter.off(event, handler);
    },

    destroy() {
      destroyed = true;
      voiceEpoch += 1;
      stopTeamPolling();
      inFlight?.abort();
      if (vapiClient) void vapiClient.stop().catch(() => undefined);
      teardownVoice();
      if (debounceTimer) clearTimeout(debounceTimer);
      emitter.clear();
    },
  };

  return agent;
}
