import { env } from './env.js';
import { searchKnowledge } from './knowledge.js';

export type VapiChatRole = 'system' | 'user' | 'assistant';

export interface VapiChatMessage {
  role: VapiChatRole;
  message: string;
  time: number;
  secondsFromStart: number;
}

export interface VapiChatTurn {
  assistantId: string;
  /** Ordered messages for this turn: optional context delta, then the user turn. */
  input: VapiChatMessage[];
  /** Snapshot channel — templated into the system prompt by Vapi. */
  variableValues: Record<string, unknown>;
  previousChatId?: string;
}

export type VapiStreamEvent =
  | { type: 'chat-id'; chatId: string }
  | { type: 'delta'; text: string }
  /** Mock transport only. Real Vapi calls the Gateway's tool endpoint directly. */
  | { type: 'tool-intent'; name: string; args: Record<string, unknown> }
  | { type: 'done' }
  | { type: 'error'; message: string };

export function buildMessage(role: VapiChatRole, message: string): VapiChatMessage {
  return { role, message, time: Date.now(), secondsFromStart: 0 };
}

export class VapiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'VapiError';
  }
}

/**
 * Streams one chat turn. Session continuity uses `previousChatId` rather than
 * Vapi sessions, because that lets every turn carry a fresh `assistantId` plus
 * refreshed `variableValues` (the two are mutually exclusive in the Chat API).
 */
export async function* streamChatTurn(turn: VapiChatTurn): AsyncGenerator<VapiStreamEvent> {
  if (env.VAPI_MOCK) {
    yield* mockChatTurn(turn);
    return;
  }

  if (!env.VAPI_PRIVATE_KEY) throw new VapiError('VAPI_PRIVATE_KEY is not configured');

  const response = await fetch(`${env.VAPI_API_BASE_URL}/chat`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.VAPI_PRIVATE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      assistantId: turn.assistantId,
      // Vapi's Chat API expects OpenAI-style input items ({ role, content }).
      // Our internal VapiChatMessage carries extra transcript fields, so map to the wire shape.
      input: turn.input.map((m) => ({ role: m.role, content: m.message })),
      stream: true,
      assistantOverrides: { variableValues: turn.variableValues },
      ...(turn.previousChatId ? { previousChatId: turn.previousChatId } : {}),
    }),
  });

  if (!response.ok || !response.body) {
    const detail = await response.text().catch(() => '');
    throw new VapiError(`Vapi chat request failed (${response.status}): ${detail.slice(0, 500)}`, response.status);
  }

  // A non-SSE response means Vapi ignored `stream` — take the whole reply at once.
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const body = (await response.json()) as VapiChatResponse;
    if (body.id) yield { type: 'chat-id', chatId: body.id };
    const text = extractOutputText(body);
    if (text) yield { type: 'delta', text };
    yield { type: 'done' };
    return;
  }

  let chatIdSeen = false;
  for await (const frame of parseSse(response.body)) {
    if (frame === '[DONE]') break;

    let event: VapiStreamFrame;
    try {
      event = JSON.parse(frame) as VapiStreamFrame;
    } catch {
      continue;
    }

    if (!chatIdSeen && typeof event.id === 'string' && event.id.length > 0) {
      chatIdSeen = true;
      yield { type: 'chat-id', chatId: event.id };
    }
    if (typeof event.delta === 'string' && event.delta.length > 0) {
      yield { type: 'delta', text: event.delta };
    }
    if (event.error) {
      yield { type: 'error', message: typeof event.error === 'string' ? event.error : JSON.stringify(event.error) };
    }
  }

  yield { type: 'done' };
}

interface VapiStreamFrame {
  id?: string;
  path?: string;
  delta?: string;
  error?: unknown;
}

interface VapiChatResponse {
  id?: string;
  output?: Array<{ role?: string; content?: string; message?: string }>;
}

/** Vapi has shipped both `content` and `message` on output items; accept either. */
function extractOutputText(body: VapiChatResponse): string {
  return (body.output ?? [])
    .filter((item) => item.role !== 'system')
    .map((item) => item.content ?? item.message ?? '')
    .join('')
    .trim();
}

async function* parseSse(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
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
        for (const line of rawEvent.split('\n')) {
          if (line.startsWith('data:')) yield line.slice(5).trim();
        }
        boundary = buffer.indexOf('\n\n');
      }
    }
    for (const line of buffer.split('\n')) {
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  } finally {
    reader.releaseLock();
  }
}

/* -------------------------------------------------------------------------- */
/* Mock transport                                                             */
/* -------------------------------------------------------------------------- */

const HUMAN_REQUEST = /\b(human|person|agent|representative|someone|talk to (a|someone)|escalate|manager)\b/i;
const ACCOUNT_REQUEST = /\b(plan|billing|invoice|subscription|account status|upgrade)\b/i;
const KNOWLEDGE_REQUEST =
  /\b(how do i (find|get|give|grant|access|locate)|what is|what'?s|why do you need|why do we need|where (is|do i|can i)|how (do i|can i)|customer id|\bcid\b|google ads|ga4|analytics access|meta business|microsoft ads|competitors?|lead notification|brand guidelines|local services)\b/i;

const fieldFromBody = (body: string, label: string): string | undefined => {
  const match = body.match(new RegExp(`\\*\\*${label}:\\*\\*\\s*([^\\n]+)`, 'i'));
  return match?.[1]?.trim();
};

/** Turn a knowledge chunk into a concise mock reply the widget can stream. */
function formatKnowledgeReply(query: string): string {
  const { chunks } = searchKnowledge(query, 2);
  if (chunks.length === 0) {
    return "I couldn't find a matching entry in the onboarding knowledge base for that. I can connect you with a teammate if you'd like.";
  }

  const top = chunks[0]!;
  const what = fieldFromBody(top.body, 'What');
  const why = fieldFromBody(top.body, 'Why');
  const where = fieldFromBody(top.body, 'Where');
  const reference = fieldFromBody(top.body, 'Reference');

  const parts = [`**${top.title}**`];
  if (what) parts.push(what);
  if (where) parts.push(where);
  if (reference) parts.push(`Reference: ${reference}`);
  if (why && parts.length < 4) parts.push(why);

  return parts.join(' ');
}

/**
 * Stands in for Vapi so the full loop — snapshot, live delta, tools, escalation —
 * can be demoed and tested without a Vapi key. It reads the same variableValues
 * the real assistant prompt would, which is what makes page-awareness visible.
 */
async function* mockChatTurn(turn: VapiChatTurn): AsyncGenerator<VapiStreamEvent> {
  const chatId = `mockchat_${Math.random().toString(36).slice(2, 10)}`;
  yield { type: 'chat-id', chatId };

  const userMessage = [...turn.input].reverse().find((m) => m.role === 'user')?.message ?? '';
  const delta = turn.input.find((m) => m.role === 'system')?.message;
  const vars = turn.variableValues as Record<string, string>;

  const where = vars['page.title'] ?? vars['page.route'] ?? 'this page';
  const step = vars['flow.step'];
  const product = vars['product'] ?? 'the product';

  if (HUMAN_REQUEST.test(userMessage)) {
    yield { type: 'tool-intent', name: 'escalate_to_human', args: { reason: userMessage, summary: `User asked for a person while on ${where}.` } };
    for (const text of chunk("Let me get a teammate involved. I've flagged this conversation for a human — they'll pick it up with your full history and the page you're on.")) {
      yield { type: 'delta', text };
    }
    yield { type: 'done' };
    return;
  }

  if (ACCOUNT_REQUEST.test(userMessage)) {
    yield { type: 'tool-intent', name: 'get_context', args: {} };
  }

  if (KNOWLEDGE_REQUEST.test(userMessage)) {
    yield { type: 'tool-intent', name: 'search_knowledge', args: { query: userMessage } };
    const reply = formatKnowledgeReply(userMessage);
    for (const text of chunk(reply)) {
      yield { type: 'delta', text };
      await new Promise((resolve) => setTimeout(resolve, 12));
    }
    yield { type: 'done' };
    return;
  }

  const lines = [
    `[mock assistant] You're on **${where}** in ${product}${step ? `, at the "${step}" step` : ''}.`,
    delta ? ' I can see you just moved here.' : '',
    ` Here's what I can help with on this step, based on your question "${userMessage.slice(0, 120)}".`,
    ' Ask me for a person any time and I will hand you off.',
  ];

  for (const text of chunk(lines.filter(Boolean).join(''))) {
    yield { type: 'delta', text };
    await new Promise((resolve) => setTimeout(resolve, 12));
  }

  yield { type: 'done' };
}

function chunk(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [text];
}

// LATER (voice): the voice channel does not proxy through here. The Gateway will
// mint a short-lived public-scoped Vapi JWT (allowedOrigins + allowedAssistantIds,
// allowTransientAssistant: false) and the browser will talk WebRTC to Vapi directly.
