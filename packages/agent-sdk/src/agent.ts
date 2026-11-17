import { contextFingerprint, renderContextDelta, type PageContext } from '@ignite/agent-contract';
import { Emitter } from './emitter.js';
import { GatewayError, streamChat } from './transport.js';
import { bootVoiceSession, linkVoiceCall, type VoiceClient } from './voice.js';
import { mountWidget } from './widget.js';
import { parseVapiVoiceMessages } from './voice-messages.js';
import type {
  Agent,
  AgentEventHandler,
  AgentEventName,
  AgentMessage,
  AgentState,
  CreateAgentOptions,
} from './types.js';

const DEFAULT_DEBOUNCE_MS = 250;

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
  let voiceFingerprint: string | undefined;
  let voiceTranscriptIds: { user?: string; assistant?: string } = {};
  let voiceContextUnsub: (() => void) | undefined;

  const state: AgentState = {
    status: 'idle',
    messages: [],
    escalated: false,
    open: options.ui?.startOpen ?? false,
    voiceActive: false,
  };

  const publish = () => emitter.emit('state', { ...state, messages: [...state.messages] });

  const addMessage = (role: AgentMessage['role'], content: string, streaming = false): AgentMessage => {
    const message: AgentMessage = { id: nextId(role), role, content, at: Date.now(), ...(streaming ? { streaming } : {}) };
    state.messages.push(message);
    emitter.emit('message', message);
    publish();
    return message;
  };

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
    const key = role;
    let existingId = voiceTranscriptIds[key];
    const existing = existingId ? state.messages.find((m) => m.id === existingId) : undefined;

    // New utterance after the previous one finalized — start a fresh bubble.
    if (partial && existing && !existing.streaming && existing.content.trim() !== text.trim()) {
      existingId = undefined;
      voiceTranscriptIds[key] = undefined;
    }

    if (existingId && existing) {
      if (existing.content === text && !partial) return;
      existing.content = text;
      existing.streaming = partial;
      publish();
      voiceTranscriptIds[key] = existing.id;
      return;
    }

    if (!text.trim()) return;
    const message = addMessage(role, text, partial);
    message.voice = true;
    voiceTranscriptIds[key] = message.id;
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

  const isDisplayableVoiceText = (text: string) => {
    const trimmed = text.trim();
    return trimmed.length > 0 && trimmed !== '[object Object]';
  };

  const markVoiceLive = () => {
    state.voiceActive = true;
    state.status = 'voice-active';
    state.voiceStatusLabel = undefined;
    publish();
  };

  const handleVoiceMessage = (raw: unknown) => {
    const lines = parseVapiVoiceMessages(raw);
    for (const line of lines) {
      if (!isDisplayableVoiceText(line.text)) continue;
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

    async sendMessage(text) {
      const trimmed = text.trim();
      if (!trimmed || destroyed) return;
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

      addMessage('user', trimmed);
      turnFailed = false;
      state.status = 'sending';
      state.error = undefined;
      publish();

      // While a teammate has the conversation there is no assistant reply to stream.
      const assistant = state.escalated ? undefined : addMessage('assistant', '', true);
      let relayed = false;
      inFlight = new AbortController();

      try {
        for await (const chunk of streamChat({
          gatewayUrl: options.gatewayUrl,
          hostToken,
          body: {
            product: options.product,
            message: trimmed,
            context: committedContext,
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
              state.escalated = true;
              emitter.emit('escalated', {
                ...(state.sessionId ? { sessionId: state.sessionId } : {}),
                ...(chunk.data ? { message: chunk.data } : {}),
              });
              publish();
              break;
            case 'relayed':
              relayed = true;
              state.escalated = true;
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
        } else if (!relayed && !turnFailed) {
          failWith('Your message did not reach the team. Please try again.');
        }
        if (!turnFailed) {
          state.status = state.escalated ? 'escalated' : 'idle';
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

    mountWidget(target) {
      return mountWidget(agent, target, options.ui ?? {});
    },

    open() {
      if (state.open) return;
      state.open = true;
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
      return { ...state, messages: [...state.messages] };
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

        state.sessionId = boot.sessionId;
        vapiClient = boot.vapi;
        voiceFingerprint = contextFingerprint(committedContext);
        voiceTranscriptIds = {};

        vapiClient.on('message', handleVoiceMessage);
        vapiClient.on('audio', (player) => {
          player.volume = 1;
          void player.play().catch(() => {
            /* autoplay may need the mic-click gesture; ignore */
          });
        });
        vapiClient.on('call-start', () => {
          markVoiceLive();
        });
        vapiClient.on('call-start-progress', (event) => {
          if (state.status !== 'voice-connecting') return;
          state.voiceStatusLabel = VOICE_PROGRESS_LABELS[event.stage] ?? 'Connecting…';
          publish();
        });
        vapiClient.on('call-start-success', (event) => {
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
          teardownVoice();
          publish();
        });
        vapiClient.on('call-start-failed', (event) => {
          const message = event.error?.trim() || 'The voice call could not start. Try again or use chat.';
          teardownVoice();
          state.error = message;
          state.status = 'error';
          emitter.emit('error', { message, cause: event });
          publish();
        });
        vapiClient.on('error', (error) => {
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
        if (state.status === 'voice-connecting') {
          markVoiceLive();
        }
      } catch (error) {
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
      if (!vapiClient) return;
      void vapiClient.stop().finally(() => {
        teardownVoice();
        publish();
      });
    },

    reset() {
      inFlight?.abort();
      if (vapiClient) void vapiClient.stop();
      teardownVoice();
      state.sessionId = undefined;
      state.messages = [];
      state.escalated = false;
      state.error = undefined;
      state.status = 'idle';
      publish();
    },

    resumeAssistant(notice?: string) {
      if (!state.escalated && !notice?.trim()) return;
      const wasEscalated = state.escalated;
      state.escalated = false;
      if (state.status === 'escalated') state.status = 'idle';
      if (notice?.trim()) addMessage('assistant', notice.trim());
      else if (wasEscalated) publish();
    },

    on<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>) {
      return emitter.on(event, handler);
    },

    off<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>) {
      emitter.off(event, handler);
    },

    destroy() {
      destroyed = true;
      inFlight?.abort();
      if (vapiClient) void vapiClient.stop();
      teardownVoice();
      if (debounceTimer) clearTimeout(debounceTimer);
      emitter.clear();
    },
  };

  return agent;
}
