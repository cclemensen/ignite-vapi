import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { SignJWT } from 'jose';

// Pin the environment before the Gateway's env module parses it (see voice-and-demo-auth.test.ts).
Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'fatal',
  VAPI_MOCK: 'true',
  VAPI_PRIVATE_KEY: '',
  VAPI_PUBLIC_KEY: '',
  VAPI_ORG_ID: '',
  VAPI_ASSISTANT_ID: 'asst_registry',
  VAPI_SQUAD_ID: '',
  HOST_JWT_SECRET: 'test-host-secret',
  HOST_JWT_PUBLIC_KEY: '',
  HOST_JWT_ISSUER: '',
  HOST_JWT_AUDIENCE: '',
  VAPI_TOOL_SECRET: 'tool-secret',
  INTERCOM_ACCESS_TOKEN: 'intercom-test',
  INTERCOM_API_BASE_URL: 'http://intercom.test',
  INTERCOM_ADMIN_ID: 'admin_1',
  DEMO_SESSION_ENABLED: '',
  DEMO_MOCK_SUPPORT_ENABLED: 'false',
  DEMO_STATIC_DIR: '',
});

const { env } = await import('../src/env.js');
const { buildServer } = await import('../src/server.js');
const { clearSupportHistoryCache } = await import('../src/history.js');

type FastifyApp = Awaited<ReturnType<typeof buildServer>>;
type Handler = (url: string, method: string, body: Record<string, unknown> | undefined) => unknown;

const calls: Array<{ url: string; method: string; body: Record<string, unknown> | undefined }> = [];
let intercom: Handler = () => ({});
const realFetch = globalThis.fetch;

const fakeFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith('http://intercom.test')) return realFetch(input, init);
  const method = init?.method ?? 'GET';
  const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
  calls.push({ url: url.replace('http://intercom.test', ''), method, body });
  return new Response(JSON.stringify(intercom(url.replace('http://intercom.test', ''), method, body) ?? {}), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
};

/** A workspace with one contact and one open conversation — enough for a handoff. */
const handoffWorkspace: Handler = (path) => {
  if (path === '/contacts/search') return { data: [{ id: 'contact_1' }] };
  if (path === '/conversations') return { conversation_id: 'conv_live' };
  return {};
};

const token = (sub: string) =>
  new SignJWT({ role: 'owner', account_id: 'acct_1', name: 'Pat Doe' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode(env.HOST_JWT_SECRET!));

const context = { product: 'onboarding', page: { route: '/start', title: 'Start' }, user: { id: 'ignored' } };

async function chat(app: FastifyApp, jwt: string, message: string, extra: Record<string, unknown> = {}) {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/chat',
    headers: { authorization: `Bearer ${jwt}` },
    payload: { product: 'onboarding', message, context, ...extra },
  });
  const chunks = res.body
    .split('\n\n')
    .filter((frame) => frame.startsWith('data: '))
    .map((frame) => JSON.parse(frame.slice(6)) as { type: string; sessionId: string; data?: string });
  return { chunks, sessionId: chunks.at(-1)?.sessionId, types: chunks.map((c) => c.type) };
}

let app: FastifyApp;

before(async () => {
  globalThis.fetch = fakeFetch as typeof fetch;
  app = await buildServer();
  await app.ready();
});

after(async () => {
  await app.close();
  globalThis.fetch = realFetch;
});

beforeEach(() => {
  calls.length = 0;
  intercom = handoffWorkspace;
  clearSupportHistoryCache();
});

describe('Assistant and Team lanes', () => {
  test('a first Team message opens an Intercom thread with that message as the opening line', async () => {
    const jwt = await token('user_lane_1');
    const turn = await chat(app, jwt, 'My Facebook page keeps disconnecting', { channel: 'team' });

    assert.ok(turn.types.includes('escalated'), turn.types.join(','));
    const opened = calls.find((c) => c.url === '/conversations' && c.method === 'POST');
    assert.ok(opened, 'conversation created');
    assert.match(JSON.stringify(opened.body), /Facebook page keeps disconnecting/);
  });

  test('later Team messages are relayed into the open thread as the customer', async () => {
    const jwt = await token('user_lane_2');
    const first = await chat(app, jwt, 'Billing question for the team', { channel: 'team' });
    calls.length = 0;

    const second = await chat(app, jwt, 'It was about $40 higher', { channel: 'team', sessionId: first.sessionId });
    assert.ok(second.types.includes('relayed'), second.types.join(','));
    const relayed = calls.find((c) => c.url === '/conversations/conv_live/reply');
    assert.equal(relayed?.body?.['type'], 'user');
    assert.equal(relayed?.body?.['message_type'], 'comment');
    assert.equal(calls.filter((c) => c.url === '/conversations').length, 0, 'no second thread');
  });

  test('Assistant messages still reach the AI while a thread is open, and are mirrored as a note', async () => {
    const jwt = await token('user_lane_3');
    const first = await chat(app, jwt, 'Question for the team', { channel: 'team' });
    calls.length = 0;

    const turn = await chat(app, jwt, 'What does this page do?', { channel: 'assistant', sessionId: first.sessionId });
    assert.ok(turn.types.includes('token'), turn.types.join(','));
    assert.ok(!turn.types.includes('relayed'));

    // The note is fire-and-forget; give it a tick.
    await new Promise((resolve) => setTimeout(resolve, 20));
    const note = calls.find((c) => c.url === '/conversations/conv_live/reply' && c.body?.['message_type'] === 'note');
    assert.ok(note, 'AI exchange mirrored to the teammate');
    assert.match(String(note.body?.['body']), /What does this page do\?/);
  });

  test('without a channel, an open handoff still takes the whole chat (older SDKs)', async () => {
    const jwt = await token('user_lane_4');
    const first = await chat(app, jwt, 'Need the team', { channel: 'team' });
    const legacy = await chat(app, jwt, 'Any update?', { sessionId: first.sessionId });
    assert.ok(legacy.types.includes('relayed'), legacy.types.join(','));
  });
});

describe('get_support_history', () => {
  const pastConversation = {
    id: 'conv_old',
    created_at: 1_700_000_000,
    updated_at: 1_700_000_500,
    state: 'closed',
    title: null,
    source: { body: '<p>I was charged for a duplicate lead</p>', author: { type: 'user', name: 'Pat Doe' } },
    conversation_parts: {
      conversation_parts: [
        { part_type: 'comment', body: 'I submitted a dispute — credit on your next invoice.', created_at: 1_700_000_100, author: { type: 'admin', name: 'Jo' } },
        { part_type: 'note', body: '[internal] customer was rude, flag account', created_at: 1_700_000_200, author: { type: 'admin', name: 'Jo' } },
        { part_type: 'assignment', body: null, created_at: 1_700_000_250, author: { type: 'admin', name: 'Jo' } },
        { part_type: 'close', body: null, created_at: 1_700_000_500, author: { type: 'admin', name: 'Jo' } },
      ],
    },
  };

  const historyWorkspace =
    (externalIdWithHistory: string): Handler =>
    (path, _method, body) => {
      if (path === '/contacts/search') {
        const value = (body?.['query'] as { value?: string } | undefined)?.value;
        return { data: value === externalIdWithHistory ? [{ id: 'contact_hist' }] : [] };
      }
      if (path === '/conversations/search') return { conversations: [{ id: 'conv_old', updated_at: 1_700_000_500 }] };
      if (path.startsWith('/conversations/conv_old')) return pastConversation;
      return {};
    };

  const callTool = (sessionId: string) =>
    app.inject({
      method: 'POST',
      url: '/v1/tools/get_support_history',
      headers: { 'x-relay-secret': env.VAPI_TOOL_SECRET! },
      payload: { sessionId, arguments: { limit: 3 } },
    });

  test("returns the session customer's past threads without internal notes", async () => {
    intercom = historyWorkspace('user_hist_1');
    const { sessionId } = await chat(app, await token('user_hist_1'), 'hello there');

    const res = await callTool(sessionId!);
    assert.equal(res.statusCode, 200, res.body);
    const data = JSON.parse((res.json() as { results: Array<{ result: string }> }).results[0]!.result) as {
      found: boolean;
      conversations: Array<{ status: string; subject?: string; messages: Array<{ from: string; name?: string; text: string }> }>;
    };

    assert.equal(data.found, true);
    const [conversation] = data.conversations;
    assert.equal(conversation!.status, 'closed');
    assert.equal(conversation!.subject, 'I was charged for a duplicate lead');
    assert.deepEqual(
      conversation!.messages.map((m) => m.from),
      ['customer', 'teammate'],
    );
    assert.equal(conversation!.messages[1]!.name, 'Jo');
    assert.ok(!JSON.stringify(data).includes('[internal]'), 'internal note leaked');

    // Looked up by the session's own user id.
    const search = calls.find((c) => c.url === '/contacts/search');
    assert.equal((search?.body?.['query'] as { value?: string }).value, 'user_hist_1');
  });

  test('a customer with no Intercom contact gets found: false', async () => {
    intercom = historyWorkspace('someone_else');
    const { sessionId } = await chat(app, await token('user_hist_2'), 'hello there');
    const data = JSON.parse((callToolResult(await callTool(sessionId!))) ) as { found: boolean; conversations: unknown[] };
    assert.equal(data.found, false);
    assert.deepEqual(data.conversations, []);
  });

  test('an Intercom failure is reported to the model, not thrown', async () => {
    intercom = () => {
      throw new Error('boom');
    };
    const { sessionId } = await chat(app, await token('user_hist_3'), 'hello there');
    const res = await callTool(sessionId!);
    assert.equal(res.statusCode, 200);
    const data = JSON.parse(callToolResult(res)) as { found: boolean; error?: string };
    assert.equal(data.found, false);
    assert.match(String(data.error), /unavailable/);
  });

  test('requires a session — the model cannot name a customer', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/tools/get_support_history',
      headers: { 'x-relay-secret': env.VAPI_TOOL_SECRET! },
      payload: { message: { toolCallList: [{ id: 't1', function: { name: 'get_support_history', arguments: { userId: 'user_hist_1' } } }] } },
    });
    assert.equal(res.statusCode, 404);
  });
});

function callToolResult(res: { json: () => unknown }): string {
  return (res.json() as { results: Array<{ result: string }> }).results[0]!.result;
}
