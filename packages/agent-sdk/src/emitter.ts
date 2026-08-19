import type { AgentEventHandler, AgentEventMap, AgentEventName } from './types.js';

type HandlerSet = Set<AgentEventHandler<AgentEventName>>;

export class Emitter {
  private handlers = new Map<AgentEventName, HandlerSet>();

  on<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>): () => void {
    const set = this.handlers.get(event) ?? new Set();
    set.add(handler as AgentEventHandler<AgentEventName>);
    this.handlers.set(event, set);
    return () => this.off(event, handler);
  }

  off<E extends AgentEventName>(event: E, handler: AgentEventHandler<E>): void {
    this.handlers.get(event)?.delete(handler as AgentEventHandler<AgentEventName>);
  }

  emit<E extends AgentEventName>(event: E, payload: AgentEventMap[E]): void {
    for (const handler of this.handlers.get(event) ?? []) {
      try {
        (handler as AgentEventHandler<E>)(payload);
      } catch (error) {
        // A broken listener in the host app must not break the conversation.
        console.error(`[agentkit] listener for "${event}" threw`, error);
      }
    }
  }

  clear(): void {
    this.handlers.clear();
  }
}
