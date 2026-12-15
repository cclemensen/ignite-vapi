import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { SignJWT } from 'jose';

// Pin the environment before the Gateway's env module parses it (see voice-and-demo-auth.test.ts).
// Globals are set on purpose: they must reach the POC product and never Rallio.
Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'fatal',
  VAPI_MOCK: 'true',
  VAPI_PRIVATE_KEY: 'vapi-private-test',
  VAPI_PUBLIC_KEY: 'vapi-public-test',
  VAPI_ORG_ID: '',
  VAPI_ASSISTANT_ID: 'asst_global_poc',
  VAPI_SQUAD_ID: 'squad_global_poc',
  VAPI_ASSISTANT_ID_RALLIO: '',
  VAPI_SQUAD_ID_RALLIO: '',
  PHONE_NUMBER_RALLIO: '',
  HOST_JWT_SECRET: 'test-host-secret',
  HOST_JWT_PUBLIC_KEY: '',
  HOST_JWT_ISSUER: '',
  HOST_JWT_AUDIENCE: '',
  VAPI_TOOL_SECRET: 'tool-secret',
  INTERCOM_ACCESS_TOKEN: '',
  DEMO_SESSION_ENABLED: 'true',
  DEMO_MOCK_SUPPORT_ENABLED: 'true',
  DEMO_STATIC_DIR: '',
  RALLIO_STATIC_DIR: '',
});

const { buildServer } = await import('../src/server.js');
const { featureEnabled, toolAllowed } = await import('../src/registry.js');
const { createSession, getSessionById } = await import('../src/sessions.js');
const { findRelatedConversation } = await import('../src/related.js');
const { MOCK_SUPPORT_HISTORY } = await import('../src/demo/mockHistory.js');
const { clearImageCache, freshImages } = await import('../src/help-images.js');

type FastifyApp = Awaited<ReturnType<typeof buildServer>>;

const hostToken = (sub: string, extra: Record<string, unknown> = {}) =>
  new SignJWT({ role: 'owner', account_id: 'sim_acct_1', ...extra })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode('test-host-secret'));

const context = (route = '/calendar') => ({ product: 'rallio', page: { route, title: 'Calendar' }, user: { id: 'host-session' } });

const toolCall = (app: FastifyApp, tool: string, sessionId: string, args: Record<string, unknown> = {}) =>
  app.inject({
    method: 'POST',
    url: `/v1/tools/${tool}`,
    headers: { 'x-vapi-secret': 'tool-secret' },
    payload: { sessionId, arguments: args },
  });

describe('Rallio launch scope', () => {
  let app: FastifyApp;
  before(async () => {
    app = await buildServer();
    await app.ready();
  });
  after(async () => app.close());

  describe('one Gateway, two products', () => {
    test('global Vapi overrides reach the POC; Rallio keeps its own squad', () => {
      const poc = app.registry.get('onboarding')!;
      const rallio = app.registry.get('rallio')!;
      assert.equal(poc.assistantId, 'asst_global_poc');
      assert.equal(poc.squadId, 'squad_global_poc');
      // Rallio's own squad (Rallio - Customer Support), from its registry entry.
      assert.equal(rallio.assistantId, '54617d39-fbcc-4198-ab0f-edd3044da012');
      assert.equal(rallio.squadId, '23053e4e-ce51-43b9-b17a-55b5c8acc1ee');
    });

    test('the POC keeps every tool, including Squad aliases', () => {
      const poc = app.registry.get('onboarding')!;
      for (const tool of ['get_context', 'search_knowledge', 'escalate_to_human', 'handoff_to_human', 'escalate_human', 'get_support_history', 'query_rallio_account', 'get_client_performance']) {
        assert.ok(toolAllowed(poc, tool), tool);
      }
    });

    test('Rallio allows only its launch tools', () => {
      const rallio = app.registry.get('rallio')!;
      for (const tool of ['get_context', 'search_knowledge', 'escalate_to_human', 'handoff_to_human', 'get_support_history']) {
        assert.ok(toolAllowed(rallio, tool), tool);
      }
      for (const tool of ['query_rallio_account', 'get_client_performance', 'some_mcp_tool']) {
        assert.equal(toolAllowed(rallio, tool), false, tool);
      }
    });

    test('phone is off until a number is configured', () => {
      assert.equal(featureEnabled(app.registry.get('rallio'), 'phone'), false);
    });
  });

  describe('disabled capabilities are refused by the backend', () => {
    for (const tool of ['query_rallio_account', 'get_client_performance']) {
      test(`${tool} is refused for a Rallio session`, async () => {
        const session = createSession('rallio', { userId: 'sim_user_gate' });
        const res = await toolCall(app, tool, session.id);
        assert.equal(res.statusCode, 200);
        const body = res.json() as { results: Array<{ error?: string; result?: string }> };
        assert.match(body.results[0]!.error ?? '', /not available/);
        assert.equal(body.results[0]!.result, undefined);
      });
    }

    test('the same tool still works for a POC session', async () => {
      const session = createSession('onboarding', { userId: 'sim_user_poc', accountId: 'acct_demo_42' });
      const res = await toolCall(app, 'get_client_performance', session.id, { service: 'paid_media' });
      const body = res.json() as { results: Array<{ error?: string; result?: string }> };
      assert.equal(body.results[0]!.error, undefined);
      assert.ok(body.results[0]!.result);
    });

    test('a wrong tool secret is still rejected before the allowlist', async () => {
      const session = createSession('rallio', { userId: 'sim_user_secret' });
      const res = await app.inject({
        method: 'POST',
        url: '/v1/tools/query_rallio_account',
        headers: { 'x-vapi-secret': 'wrong' },
        payload: { sessionId: session.id, arguments: {} },
      });
      assert.equal(res.statusCode, 401);
    });
  });

  describe('widget routes', () => {
    test('config exposes launch features and no account data', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/products/rallio/config' });
      assert.equal(res.statusCode, 200);
      const config = res.json() as { features: Record<string, boolean>; phone?: unknown; displayName: string };
      assert.equal(config.displayName, 'Rallio Assistant');
      assert.equal(config.features.accountData, false);
      assert.equal(config.features.phone, false);
      assert.equal(config.phone, undefined);
      for (const key of ['voice', 'escalation', 'supportHistory', 'relatedIssues', 'sourceReferences']) assert.equal(config.features[key], true, key);
    });

    test('unknown products 404', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/products/nope/config' });
      assert.equal(res.statusCode, 404);
    });

    test('handoff opens a connection with the Rallio wording', async () => {
      const auth = await hostToken('sim_user_handoff', { simulated: true });
      const res = await app.inject({
        method: 'POST',
        url: '/v1/handoff',
        headers: { authorization: `Bearer ${auth}` },
        payload: { product: 'rallio', context: context() },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json() as { sessionId: string; delivered: boolean; message: string };
      assert.equal(body.delivered, true);
      assert.match(body.message, /connected with Rallio Support/);
      assert.equal(getSessionById(body.sessionId)?.escalated, true);
    });

    test('handoff needs a signed-in user', async () => {
      const res = await app.inject({ method: 'POST', url: '/v1/handoff', payload: { product: 'rallio', context: context() } });
      assert.equal(res.statusCode, 401);
    });

    test('history lists only the caller’s own conversations (demo fixtures for simulated users)', async () => {
      const auth = await hostToken('sim_user_history', { simulated: true });
      const res = await app.inject({ method: 'GET', url: '/v1/support/history?product=rallio', headers: { authorization: `Bearer ${auth}` } });
      assert.equal(res.statusCode, 200);
      const body = res.json() as { conversations: unknown[] };
      assert.equal(body.conversations.length, MOCK_SUPPORT_HISTORY.length);
    });

    test('related lookup recognizes an earlier issue', async () => {
      const auth = await hostToken('sim_user_related', { simulated: true });
      const res = await app.inject({
        method: 'POST',
        url: '/v1/support/related',
        headers: { authorization: `Bearer ${auth}` },
        payload: { product: 'rallio', query: 'I can’t access my paid media analytics' },
      });
      assert.equal(res.statusCode, 200);
      assert.equal((res.json() as { match?: { id: string } }).match?.id, 'demo_conv_1');
    });

    test('a disabled feature is refused on its route', async () => {
      const rallio = app.registry.get('rallio')!;
      const saved = { ...rallio.features };
      rallio.features.voice = false;
      rallio.features.supportHistory = false;
      try {
        const auth = await hostToken('sim_user_off', { simulated: true });
        const voice = await app.inject({
          method: 'POST',
          url: '/v1/voice/session',
          headers: { authorization: `Bearer ${auth}` },
          payload: { product: 'rallio', context: context() },
        });
        assert.equal(voice.statusCode, 403);
        const history = await app.inject({ method: 'GET', url: '/v1/support/history?product=rallio', headers: { authorization: `Bearer ${auth}` } });
        assert.equal(history.statusCode, 403);
        // relatedIssues depends on supportHistory.
        const related = await app.inject({
          method: 'POST',
          url: '/v1/support/related',
          headers: { authorization: `Bearer ${auth}` },
          payload: { product: 'rallio', query: 'paid media analytics access' },
        });
        assert.equal(related.statusCode, 403);
        const session = createSession('rallio', { userId: 'sim_user_off' });
        const tool = await toolCall(app, 'get_support_history', session.id);
        assert.match((tool.json() as { results: Array<{ error?: string }> }).results[0]!.error ?? '', /not available/);
      } finally {
        Object.assign(rallio.features, saved);
      }
    });
  });

  describe('chat', () => {
    // The public article page, as Intercom serves it: the corpus screenshots with freshly signed links.
    const realFetch = globalThis.fetch;
    before(() => {
      globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input);
        if (!url.startsWith('https://intercom.help/ralliohelpcenter/')) return realFetch(input, init);
        const slug = url.split('/').pop()!;
        const article = await readFile(new URL(`../../../knowledge/rallio-help/${slug}.md`, import.meta.url), 'utf8');
        const imgs = [...article.matchAll(/!\[[^\]]*\]\((https:\/\/[^)]+)\)/g)].map(
          (m) => `<img src="${m[1]}?expires=9999999999&amp;signature=fresh">`,
        );
        return new Response(`<html><body>${imgs.join('')}</body></html>`, { headers: { 'content-type': 'text/html' } });
      }) as typeof fetch;
    });
    after(() => {
      globalThis.fetch = realFetch;
      clearImageCache();
    });

    test('screenshots stay out of what the model reads', async () => {
      const session = createSession('rallio', { userId: 'sim_user_shots' });
      const res = await toolCall(app, 'search_knowledge', session.id, { query: 'create a post content creator' });
      const body = res.json() as { results: Array<{ result?: string }> };
      const found = JSON.parse(body.results[0]!.result!) as { chunks: Array<{ body: string; images?: unknown }> };
      assert.ok(found.chunks.length > 0);
      for (const chunk of found.chunks) {
        assert.equal(chunk.images, undefined);
        assert.doesNotMatch(chunk.body, /!\[|intercom-attachments|intercomcdn/);
      }
      assert.ok(getSessionById(session.id)?.pendingSources?.some((s) => s.images?.length), 'screenshots recorded for the widget');
    });

    test('a Rallio answer carries its Help Center sources', async () => {
      const auth = await hostToken('sim_user_chat', { simulated: true });
      const res = await app.inject({
        method: 'POST',
        url: '/v1/chat',
        headers: { authorization: `Bearer ${auth}` },
        payload: { product: 'rallio', message: 'How do I create and schedule a post?', context: context() },
      });
      assert.equal(res.statusCode, 200);
      const frames = res.body
        .split('\n\n')
        .map((raw) => raw.replace(/^data: /, ''))
        .filter((raw) => raw.startsWith('{'))
        .map((raw) => JSON.parse(raw) as { type: string; data?: string });
      const sources = frames.find((f) => f.type === 'sources');
      assert.ok(sources, 'expected a sources frame');
      const list = JSON.parse(sources.data!) as Array<{ url: string; images?: Array<{ url: string }> }>;
      assert.ok(list.length > 0 && list.length <= 2);
      for (const s of list) assert.match(s.url, /^https:\/\/intercom\.help\/ralliohelpcenter\//);
      const images = list.flatMap((s) => s.images ?? []);
      assert.ok(images.length > 0 && images.length <= 6, 'expected screenshots from the matched sections');
      for (const image of images) assert.match(image.url, /\/i\/o\/\d+\/.+\?expires=9999999999&signature=fresh$/);
      assert.ok(frames.findIndex((f) => f.type === 'sources') < frames.findIndex((f) => f.type === 'done'));
    });
  });
});

describe('related-issue matcher', () => {
  test('matches on shared keywords', () => {
    assert.equal(findRelatedConversation('My Facebook account got disconnected again', MOCK_SUPPORT_HISTORY)?.id, 'demo_conv_2');
  });
  test('ignores unrelated questions', () => {
    assert.equal(findRelatedConversation('How do I schedule a post?', MOCK_SUPPORT_HISTORY), undefined);
  });
  test('skips the conversation that is open right now', () => {
    const current = MOCK_SUPPORT_HISTORY.map((c) => (c.id === 'demo_conv_1' ? { ...c, current: true } : c));
    assert.equal(findRelatedConversation('paid media analytics access', current), undefined);
  });
});

describe('help screenshots', () => {
  const article = 'https://intercom.help/ralliohelpcenter/en/articles/1-test';
  const stored = [
    { url: 'https://r.intercom-attachments-1.com/i/o/11/aa/one.jpeg' },
    { url: 'https://downloads.intercomcdn.com/i/o/22/bb/two.jpg' },
    { url: 'https://r.intercom-attachments-1.com/i/o/33/cc/gone.jpeg' },
    { url: 'https://cdn.example.com/logo.png', alt: 'Logo' },
  ];
  const realFetch = globalThis.fetch;
  let calls = 0;
  let fail = false;
  before(() => {
    globalThis.fetch = (async () => {
      calls += 1;
      if (fail) throw new Error('offline');
      return new Response(
        '<img src="https://r.intercom-attachments-1.com/i/o/11/aa/one.jpeg?expires=5&amp;signature=new1"><img src="https://downloads.intercomcdn.com/i/o/22/bb/two.jpg?expires=5&amp;signature=new2">',
      );
    }) as typeof fetch;
  });
  after(() => {
    globalThis.fetch = realFetch;
    clearImageCache();
  });

  test('swaps in current links, keeps other hosts, drops screenshots the page no longer has', async () => {
    clearImageCache();
    assert.deepEqual(await freshImages(article, stored), [
      { url: 'https://r.intercom-attachments-1.com/i/o/11/aa/one.jpeg?expires=5&signature=new1' },
      { url: 'https://downloads.intercomcdn.com/i/o/22/bb/two.jpg?expires=5&signature=new2' },
      { url: 'https://cdn.example.com/logo.png', alt: 'Logo' },
    ]);
  });

  test('reads each article page once while its links are current', async () => {
    clearImageCache();
    calls = 0;
    await freshImages(article, stored);
    await freshImages(article, stored);
    assert.equal(calls, 1);
  });

  test('a failed read shows no Intercom screenshots and is retried next time', async () => {
    clearImageCache();
    calls = 0;
    fail = true;
    assert.deepEqual(await freshImages(article, stored), [{ url: 'https://cdn.example.com/logo.png', alt: 'Logo' }]);
    fail = false;
    assert.equal((await freshImages(article, stored)).length, 3);
    assert.equal(calls, 2);
  });
});
