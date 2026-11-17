import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from './env.js';

/**
 * Minimal Intercom REST client for the human-handoff relay. Only the calls the
 * relay needs: find/create the contact, open a conversation as that contact,
 * post the AI transcript as an internal note, and relay later user messages.
 */

export class IntercomError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'IntercomError';
  }
}

export const intercomEnabled = (): boolean => Boolean(env.INTERCOM_ACCESS_TOKEN);

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  if (!env.INTERCOM_ACCESS_TOKEN) throw new IntercomError('INTERCOM_ACCESS_TOKEN is not configured');

  const response = await fetch(`${env.INTERCOM_API_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.INTERCOM_ACCESS_TOKEN}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Intercom-Version': env.INTERCOM_API_VERSION,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new IntercomError(`Intercom ${method} ${path} failed (${response.status}): ${text.slice(0, 300)}`, response.status);
  }
  return (text ? JSON.parse(text) : {}) as T;
}

let cachedAdminId: string | undefined;

/** The admin that authors internal notes: configured, or the token's own admin. */
export async function noteAuthorId(): Promise<string> {
  if (env.INTERCOM_ADMIN_ID) return env.INTERCOM_ADMIN_ID;
  if (cachedAdminId) return cachedAdminId;
  const me = await call<{ id?: string | number }>('GET', '/me');
  if (me.id === undefined) throw new IntercomError('GET /me returned no admin id');
  cachedAdminId = String(me.id);
  return cachedAdminId;
}

interface ContactRef {
  id: string;
}

/**
 * Finds the contact by the host app's user id (Intercom `external_id`, the same
 * value Rallio's Messenger boot sends as `user_id`), creating it if needed, so
 * the handoff lands on the customer's existing Intercom profile.
 */
export async function findOrCreateContact(user: { userId: string; email?: string; name?: string }): Promise<ContactRef> {
  const found = await call<{ data?: Array<{ id: string }> }>('POST', '/contacts/search', {
    query: { field: 'external_id', operator: '=', value: user.userId },
  });
  const existing = found.data?.[0];
  if (existing) return { id: existing.id };

  try {
    const created = await call<{ id: string }>('POST', '/contacts', {
      role: 'user',
      external_id: user.userId,
      ...(user.email ? { email: user.email } : {}),
      ...(user.name ? { name: user.name } : {}),
    });
    return { id: created.id };
  } catch (error) {
    // A contact with this email but no external_id already exists — reuse it.
    if (error instanceof IntercomError && error.status === 409 && user.email) {
      const byEmail = await call<{ data?: Array<{ id: string }> }>('POST', '/contacts/search', {
        query: { field: 'email', operator: '=', value: user.email },
      });
      if (byEmail.data?.[0]) return { id: byEmail.data[0].id };
    }
    throw error;
  }
}

/** Opens a conversation *from* the contact, so it lands in the inbox like any inbound chat. */
export async function createConversation(contactId: string, body: string): Promise<string> {
  const result = await call<{ conversation_id?: string | number; id?: string | number }>('POST', '/conversations', {
    from: { type: 'user', id: contactId },
    body,
  });
  const conversationId = result.conversation_id ?? result.id;
  if (conversationId === undefined) throw new IntercomError('POST /conversations returned no conversation id');
  return String(conversationId);
}

export async function addNote(conversationId: string, body: string): Promise<void> {
  await call('POST', `/conversations/${encodeURIComponent(conversationId)}/reply`, {
    message_type: 'note',
    type: 'admin',
    admin_id: await noteAuthorId(),
    body,
  });
}

export async function replyAsUser(conversationId: string, contactId: string, body: string): Promise<void> {
  await call('POST', `/conversations/${encodeURIComponent(conversationId)}/reply`, {
    message_type: 'comment',
    type: 'user',
    intercom_user_id: contactId,
    body,
  });
}

/** Intercom signs webhook bodies: `X-Hub-Signature: sha1=<hex HMAC-SHA1(client_secret, raw body)>`. */
export function verifyWebhookSignature(rawBody: string, header: string | undefined): boolean {
  if (!env.INTERCOM_CLIENT_SECRET) return env.NODE_ENV !== 'production';
  if (!header?.startsWith('sha1=')) return false;
  const expected = Buffer.from(createHmac('sha1', env.INTERCOM_CLIENT_SECRET).update(rawBody).digest('hex'));
  const actual = Buffer.from(header.slice(5));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Plain text → Intercom's HTML body (one <p> per line). */
export const toIntercomHtml = (text: string): string =>
  text
    .split('\n')
    .map((line) => `<p>${escapeHtml(line) || '<br>'}</p>`)
    .join('');

/** Intercom part body (HTML) → plain text for the chat widget. */
export const fromIntercomHtml = (html: string): string =>
  html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
