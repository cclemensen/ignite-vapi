export { createAgent } from './agent.js';
export { GatewayError, streamChat } from './transport.js';
export { renderMarkdown } from './markdown.js';
export { injectStyles } from './styles.js';
export type {
  Agent,
  AgentEventHandler,
  AgentEventMap,
  AgentEventName,
  AgentMessage,
  AgentState,
  AgentStatus,
  AgentUiOptions,
  CreateAgentOptions,
} from './types.js';

// Re-exported so host apps have one import for the contract as well.
export type { ChatChunk, ChatRequest, EscalationRequest, PageContext } from '@ignite/agent-contract';
