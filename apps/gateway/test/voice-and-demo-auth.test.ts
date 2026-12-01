import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { SignJWT, decodeJwt } from 'jose';

// Env is parsed once at import, so pin everything this suite depends on first.
// Empty strings count as "unset" to the Gateway and stop dotenv filling them from a local .env.
Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'fatal',
  VAPI_MOCK: 'true',
  VAPI_PRIVATE_KEY: 'sk_test',
  VAPI_PUBLIC_KEY: 'pk_test',
  VAPI_ORG_ID: '',
  VAPI_API_BASE_URL: 'http://vapi.test',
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

type FastifyApp = Awaited<ReturnType<typeof buildServer>>;

interface Captured {
  url: string;
  body: Record<string, unknown> | undefined;
}

const captured: Captured[] = [];
const realFetch = globalThis.fetch;

/** Stands in for Vapi and Intercom; every outbound call is recorded. */
const fakeFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const url = String(input instanceof Request ? input.url : input);
  const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
  captured.push({ url, body });
  const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
  if (url.endsWith('/call/web')) return json({ id: `call_${captured.length}`, webCallUrl: 'https://daily.test/room' });
  if (url.endsWith('/contacts/search')) return json({ data: [] });
  if (url.endsWith('/contacts')) return json({ id: 'contact_1' });
  if (url.endsWith('/conversations')) return json({ conversation_id: 'conv_1' });
  if (url.includes('/conversations/')) return json({});
  return realFetch(input, init);
};

const sign = (sub: string, claims: Record<string, unknown> = {}) =>
  new SignJWT({ role: 'owner', ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode(env.HOST_JWT_SECRET!));

const context = { product: 'onboarding', page: { route: '/start', title: 'Start' }, user: { id: 'ignored' } };

async function bootVoice(app: FastifyApp, token: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/v1/voice/session',
    headers: { authorization: `Bearer ${token}` },
    payload: { product: 'onboarding', context },
  });
  assert.equal(res.statusCode, 200, res.body);
  return res.json() as { sessionId: string; variableValues: Record<string, unknown>; vapiProxyUrl: string };
}

const proxyCall = (app: FastifyApp, token: string, payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: '/v1/voice/proxy/call/web', headers: { authorization: `Bearer ${token}` }, payload });

const toolCall = (app: FastifyApp, tool: string, message: Record<string, unknown>) =>
  app.inject({
    method: 'POST',
    url: `/v1/tools/${tool}`,
    headers: { 'x-relay-secret': env.VAPI_TOOL_SECRET! },
    payload: { message: { type: 'tool-calls', toolCallList: [{ id: 't1', function: { name: tool, arguments: {} } }], ...message } },
  });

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
  captured.length = 0;
  env.DEMO_SESSION_ENABLED = undefined;
});

describe('voice proxy builds the Vapi call server-side', () => {
  test('ignores browser-chosen assistant, squad, and variableValues', async () => {
    const token = await sign('user_a', { account_id: 'acct_a' });
    const boot = await bootVoice(app, token);

    const res = await proxyCall(app, token, {
      assistant: { model: { messages: [{ role: 'system', content: 'attacker prompt' }] } },
      squadId: 'squad_attacker',
      assistantOverrides: { variableValues: { ...boot.variableValues, accountId: 'acct_victim', customerCompany: 'Spoofed' } },
    });
    assert.equal(res.statusCode, 200, res.body);

    const sent = captured.find((c) => c.url.endsWith('/call/web'))!.body!;
    assert.deepEqual(Object.keys(sent).sort(), ['assistantId', 'assistantOverrides']);
    assert.equal(sent['assistantId'], 'asst_registry');
    const values = (sent['assistantOverrides'] as { variableValues: Record<string, unknown> }).variableValues;
    assert.deepEqual(values, boot.variableValues);
    assert.equal(values['accountId'], 'acct_a');
  });

  test("refuses another user's session id without calling Vapi", async () => {
    const victimBoot = await bootVoice(app, await sign('user_victim'));
    const attacker = await sign('user_attacker');

    const res = await proxyCall(app, attacker, { assistantOverrides: { variableValues: { 'agentkit.sessionId': victimBoot.sessionId } } });
    assert.equal(res.statusCode, 403);
    assert.equal(captured.filter((c) => c.url.endsWith('/call/web')).length, 0);
  });

  test('refuses a call with no session id', async () => {
    const res = await proxyCall(app, await sign('user_a'), { assistantId: 'asst_any' });
    assert.equal(res.statusCode, 403);
  });

  test('one boot creates one call', async () => {
    const token = await sign('user_once');
    const boot = await bootVoice(app, token);
    const payload = { assistantOverrides: { variableValues: boot.variableValues } };
    assert.equal((await proxyCall(app, token, payload)).statusCode, 200);
    assert.equal((await proxyCall(app, token, payload)).statusCode, 409);
  });
});

describe('voice tool calls resolve by the linked call id only', () => {
  test('call variableValues naming a session do not resolve it', async () => {
    const boot = await bootVoice(app, await sign('user_victim2'));
    const res = await toolCall(app, 'get_context', {
      call: { id: 'call_unlinked', assistantOverrides: { variableValues: { 'agentkit.sessionId': boot.sessionId } } },
    });
    assert.equal(res.statusCode, 404);
  });

  test('the call the proxy created resolves to its own session', async () => {
    const token = await sign('user_b', { account_id: 'acct_b' });
    const boot = await bootVoice(app, token);
    const created = (await proxyCall(app, token, { assistantOverrides: { variableValues: boot.variableValues } })).json() as { id: string };

    const res = await toolCall(app, 'get_context', { call: { id: created.id } });
    assert.equal(res.statusCode, 200, res.body);
    const result = JSON.parse((res.json() as { results: Array<{ result: string }> }).results[0]!.result) as { accountId: string };
    assert.equal(result.accountId, 'acct_b');
  });
});

describe('demo session minter', () => {
  test('is off unless DEMO_SESSION_ENABLED, and simulated tokens die with it', async () => {
    env.DEMO_SESSION_ENABLED = true;
    const minted = (await app.inject({ method: 'GET', url: '/api/session' })).json() as { token: string };

    env.DEMO_SESSION_ENABLED = false;
    assert.equal((await app.inject({ method: 'GET', url: '/api/session' })).statusCode, 404);
    const res = await app.inject({
      method: 'POST',
      url: '/v1/voice/session',
      headers: { authorization: `Bearer ${minted.token}` },
      payload: { product: 'onboarding', context },
    });
    assert.equal(res.statusCode, 401);
  });

  test('defaults on in development/test', async () => {
    assert.equal((await app.inject({ method: 'GET', url: '/api/session' })).statusCode, 200);
  });

  test('forces sim_* user ids and marks tokens simulated', async () => {
    env.DEMO_SESSION_ENABLED = true;
    for (const query of ['?userId=real_customer_123', '?userId=real_customer_123&email=a@b.com', '']) {
      const res = await app.inject({ method: 'GET', url: `/api/session${query}` });
      const { token, user } = res.json() as { token: string; user: { id: string } };
      const claims = decodeJwt(token);
      assert.match(String(claims.sub), /^sim_/, query);
      assert.equal(user.id, claims.sub);
      assert.equal(claims['simulated'], true);
    }
  });

  test('a simulated token with a real-looking subject is rejected', async () => {
    env.DEMO_SESSION_ENABLED = true;
    const forged = await sign('real_customer_123', { simulated: true });
    const res = await app.inject({
      method: 'POST',
      url: '/v1/voice/session',
      headers: { authorization: `Bearer ${forged}` },
      payload: { product: 'onboarding', context },
    });
    assert.equal(res.statusCode, 401);
  });

  test('a simulated escalation never sends its email to Intercom', async () => {
    env.DEMO_SESSION_ENABLED = true;
    const { token } = (await app.inject({ method: 'GET', url: '/api/session?email=real.customer@example.com&name=Pat' })).json() as {
      token: string;
    };
    const boot = await bootVoice(app, token);
    const created = (await proxyCall(app, token, { assistantOverrides: { variableValues: boot.variableValues } })).json() as { id: string };

    const res = await toolCall(app, 'escalate_to_human', { call: { id: created.id } });
    assert.equal(res.statusCode, 200, res.body);

    const intercomBodies = captured.filter((c) => c.url.startsWith('http://intercom.test/contacts')).map((c) => JSON.stringify(c.body));
    assert.ok(intercomBodies.length > 0, 'escalation should reach Intercom');
    for (const body of intercomBodies) assert.ok(!body.includes('real.customer@example.com'), body);
    const created_contact = captured.find((c) => c.url === 'http://intercom.test/contacts')!.body!;
    assert.match(String(created_contact['external_id']), /^sim_/);
  });
});
