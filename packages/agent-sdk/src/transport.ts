import type { ChatChunk, ChatRequest } from '@ignite/agent-contract';

export interface StreamChatOptions {
  gatewayUrl: string;
  hostToken: string;
  body: ChatRequest;
  signal?: AbortSignal;
}

export class GatewayError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'GatewayError';
  }
}

/**
 * The browser's only network dependency: POST to the Gateway and read back
 * `ChatChunk` frames. No Vapi SDK, no Vapi key, no Vapi origin.
 */
export async function* streamChat(options: StreamChatOptions): AsyncGenerator<ChatChunk> {
  const url = `${options.gatewayUrl.replace(/\/$/, '')}/v1/chat`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${options.hostToken}`,
    },
    body: JSON.stringify(options.body),
    ...(options.signal ? { signal: options.signal } : {}),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new GatewayError(
      response.status === 401
        ? 'Your session expired. Refresh the page and try again.'
        : `Gateway error (${response.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`,
      response.status,
    );
  }
  if (!response.body) throw new GatewayError('Gateway returned an empty stream');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const rawEvent = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const chunk = parseEvent(rawEvent);
        if (chunk) yield chunk;
        boundary = buffer.indexOf('\n\n');
      }
    }
    const trailing = parseEvent(buffer);
    if (trailing) yield trailing;
  } finally {
    reader.releaseLock();
  }
}

function parseEvent(rawEvent: string): ChatChunk | null {
  const data = rawEvent
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .join('');

  if (!data) return null;
  try {
    return JSON.parse(data) as ChatChunk;
  } catch {
    return null;
  }
}
