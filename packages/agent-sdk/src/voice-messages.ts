export interface ParsedVoiceLine {
  role: 'user' | 'assistant';
  text: string;
  partial: boolean;
  source: 'transcript';
}

const SKIP_OBJECT = '[object Object]';

function isDisplayable(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed !== SKIP_OBJECT;
}

/** Pull human-readable text from Vapi message payloads (nested objects, arrays, deltas). */
function extractText(value: unknown, depth = 0): string {
  if (depth > 8) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (!value || typeof value !== 'object') return '';

  if (Array.isArray(value)) {
    return value
      .map((item) => extractText(item, depth + 1))
      .filter(isDisplayable)
      .join('')
      .trim();
  }

  const record = value as Record<string, unknown>;
  const type = String(record.type ?? '');

  if (
    type === 'tool-calls' ||
    type === 'tool-call' ||
    type === 'function-call' ||
    type === 'function' ||
    type === 'tool'
  ) {
    return '';
  }

  if (type === 'response.output_text.delta' && typeof record.delta === 'string') {
    return record.delta.trim();
  }
  if (type === 'response.output_text.done' && typeof record.text === 'string') {
    return record.text.trim();
  }

  for (const key of [
    'transcript',
    'originalTranscript',
    'text',
    'token',
    'delta',
    'content',
    'message',
    'output',
  ]) {
    const nested = record[key];
    if (typeof nested === 'string' && nested.trim()) return nested.trim();
    const fromNested = extractText(nested, depth + 1);
    if (isDisplayable(fromNested)) return fromNested;
  }

  return '';
}

function roleFrom(value: unknown): 'user' | 'assistant' {
  const role = String(value ?? '').toLowerCase();
  return role === 'user' || role === 'customer' ? 'user' : 'assistant';
}

function unwrap(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const outer = raw as Record<string, unknown>;
  if (outer.message && typeof outer.message === 'object') {
    return outer.message as Record<string, unknown>;
  }
  return outer;
}

/**
 * Normalize Vapi Web SDK `message` events into displayable transcript lines.
 * Voice UI uses `transcript` only — conversation-update and model-output duplicate the same speech.
 */
export function parseVapiVoiceMessages(raw: unknown): ParsedVoiceLine[] {
  const message = unwrap(raw);
  if (!message) return [];

  const type = String(message.type ?? '');

  if (type !== 'transcript' && !type.startsWith('transcript')) {
    return [];
  }

  const text = extractText(message.transcript ?? message.originalTranscript ?? message.text);
  if (!isDisplayable(text)) return [];

  return [
    {
      role: roleFrom(message.role),
      text,
      partial: message.transcriptType === 'partial',
      source: 'transcript',
    },
  ];
}

/** @deprecated Use parseVapiVoiceMessages */
export function parseVapiVoiceMessage(raw: unknown): ParsedVoiceLine | null {
  return parseVapiVoiceMessages(raw)[0] ?? null;
}
