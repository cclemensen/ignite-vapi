import { contextFingerprint, type PageContext } from '@ignite/agent-contract';
import { Emitter } from './emitter.js';
import { GatewayError, streamChat } from './transport.js';
import { mountWidget } from './widget.js';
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

  const state: AgentState = {
    status: 'idle',
    messages: [],
    escalated: false,
    open: options.ui?.startOpen ?? false,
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
    state.status = 'error';
    state.error = message;
    emitter.emit('error', { message, ...(cause !== undefined ? { cause } : {}) });
    publish();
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

      const assistant = addMessage('assistant', '', true);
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
              if (chunk.data) {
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
            case 'error':
              failWith(chunk.data ?? 'The assistant hit an error.');
              break;
            case 'done':
              break;
          }
        }

        assistant.streaming = false;
        if (!assistant.content.trim()) {
          state.messages = state.messages.filter((m) => m.id !== assistant.id);
          if (!turnFailed) failWith('The assistant did not respond. Please try again.');
        }
        if (!turnFailed) {
          state.status = state.escalated ? 'escalated' : 'idle';
        }
        publish();
      } catch (error) {
        assistant.streaming = false;
        state.messages = state.messages.filter((m) => m.id !== assistant.id || m.content.trim().length > 0);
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

    reset() {
      inFlight?.abort();
      state.sessionId = undefined;
      state.messages = [];
      state.escalated = false;
      state.error = undefined;
      state.status = 'idle';
      publish();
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
      if (debounceTimer) clearTimeout(debounceTimer);
      emitter.clear();
    },
  };

  return agent;
}
