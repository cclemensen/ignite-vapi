import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { SignJWT } from 'jose';

// Real (non-mock) Vapi transport against a stand-in, so the request bodies can be inspected.
Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'fatal',
  VAPI_MOCK: 'false',
  VAPI_PRIVATE_KEY: 'sk_test',
  VAPI_PUBLIC_KEY: '',
  VAPI_ORG_ID: '',
  VAPI_API_BASE_URL: 'http://vapi.test',
  VAPI_ASSISTANT_ID: 'asst_registry',
  VAPI_SQUAD_ID: '',
  HOST_JWT_SECRET: 'test-host-secret',
  HOST_JWT_PUBLIC_KEY: '',
  HOST_JWT_ISSUER: '',
  HOST_JWT_AUDIENCE: '',
  VAPI_TOOL_SECRET: 'tool-secret',
  INTERCOM_ACCESS_TOKEN: '',
  DEMO_SESSION_ENABLED: '',
  DEMO_MOCK_SUPPORT_ENABLED: 'false',
  DEMO_STATIC_DIR: '',
});

const { env } = await import('../src/env.js');
const { buildServer } = await import('../src/server.js');
const { MAX_THREADS, createSession, getThread } = await import('../src/sessions.js');

type FastifyApp = Awaited<ReturnType<typeof buildServer>>;

const vapiTurns: Array<{ previousChatId?: string; input: Array<{ role: string; content: string }> }> = [];
let chatSeq = 0;
const realFetch = globalThis.fetch;

/** Non-streaming Vapi Chat API: returns a new chat id per turn. */
const fakeFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const url = String(input instanceof Request ? input.url : input);
  if (url !== 'http://vapi.test/chat') return realFetch(input, init);
  const body = JSON.parse(String(init?.body)) as { previousChatId?: string; input: Array<{ role: string; content: string }> };
  vapiTurns.push(body);
  chatSeq += 1;
  return new Response(JSON.stringify({ id: `chat_${chatSeq}`, output: [{ role: 'assistant', content: `reply ${chatSeq}` }] }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
};

const token = (sub: string) =>
  new SignJWT({ role: 'owner' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode(env.HOST_JWT_SECRET!));

const contextAt = (route: string) => ({ product: 'onboarding', page: { route, title: route }, user: { id: 'ignored' } });

async function chat(app: FastifyApp, jwt: string, payload: Record<string, unknown>) {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/chat',
    headers: { authorization: `Bearer ${jwt}` },
    payload: { product: 'onboarding', context: contextAt('/a'), ...payload },
  });
  const frames = res.body
    .split('\n\n')
    .filter((f) => f.startsWith('data: '))
    .map((f) => JSON.parse(f.slice(6)) as { type: string; sessionId: string });
  return { status: res.statusCode, sessionId: frames.at(-1)?.sessionId };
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
  vapiTurns.length = 0;
});

describe('assistant chats (threads)', () => {
  test('each chat chains its own Vapi conversation', async () => {
    const jwt = await token('user_threads_1');
    const first = await chat(app, jwt, { message: 'about leads', threadId: 'chat_a' });
    const sessionId = first.sessionId!;
    await chat(app, jwt, { message: 'about facebook', threadId: 'chat_b', sessionId });
    await chat(app, jwt, { message: 'more on leads', threadId: 'chat_a', sessionId });
    await chat(app, jwt, { message: 'more on facebook', threadId: 'chat_b', sessionId });

    assert.equal(vapiTurns.length, 4);
    assert.equal(vapiTurns[0]!.previousChatId, undefined, 'chat A starts fresh');
    assert.equal(vapiTurns[1]!.previousChatId, undefined, 'chat B starts fresh — not chained to A');
    assert.equal(vapiTurns[2]!.previousChatId, 'chat_1', 'chat A continues from its own last turn');
    assert.equal(vapiTurns[3]!.previousChatId, 'chat_2', 'chat B continues from its own last turn');
  });

  test('no threadId keeps the single default chat', async () => {
    const jwt = await token('user_threads_2');
    const first = await chat(app, jwt, { message: 'one' });
    await chat(app, jwt, { message: 'two', sessionId: first.sessionId });
    assert.equal(vapiTurns[1]!.previousChatId, `chat_${chatSeq - 1}`);
  });

  test('a page change is announced to each chat on its next turn', async () => {
    const jwt = await token('user_threads_3');
    const first = await chat(app, jwt, { message: 'hi', threadId: 'chat_a' });
    const sessionId = first.sessionId!;
    await chat(app, jwt, { message: 'hi', threadId: 'chat_b', sessionId });
    vapiTurns.length = 0;

    await chat(app, jwt, { message: 'now?', threadId: 'chat_a', sessionId, context: contextAt('/b') });
    await chat(app, jwt, { message: 'and here?', threadId: 'chat_b', sessionId, context: contextAt('/b') });
    for (const turn of vapiTurns) {
      assert.ok(
        turn.input.some((m) => m.role === 'system' && m.content.startsWith('[page context update]')),
        'each chat hears about the move once',
      );
    }
  });

  test('rejects a malformed threadId', async () => {
    const res = await chat(app, await token('user_threads_4'), { message: 'x', threadId: 'bad id!' });
    assert.equal(res.status, 400);
  });

  test('keeps at most MAX_THREADS chats, dropping the least recently used', () => {
    const session = createSession('onboarding', { userId: 'user_threads_5' });
    for (let i = 0; i <= MAX_THREADS; i += 1) {
      getThread(session, `t${i}`).lastUsedAt = i; // t0 is the oldest
    }
    assert.equal(session.threads.size, MAX_THREADS);
    assert.ok(!session.threads.has('t0'));
  });
});
