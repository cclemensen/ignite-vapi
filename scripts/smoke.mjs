/**
 * End-to-end smoke test against a running Gateway.
 *
 *   pnpm dev:gateway        # in one terminal (VAPI_MOCK=true)
 *   pnpm smoke              # in another
 *
 * Covers the crawl acceptance criteria: host-JWT auth, the snapshot turn, a live
 * context delta on route change, the get_context server tool, and escalation.
 */
import { SignJWT } from 'jose';

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8787';
const SECRET = process.env.HOST_JWT_SECRET ?? 'dev-only-host-jwt-secret-change-me';
const TOOL_SECRET = process.env.VAPI_TOOL_SECRET ?? '';

let failures = 0;
const check = (label, condition, detail = '') => {
  const ok = Boolean(condition);
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail && !ok ? ` — ${detail}` : ''}`);
};

const hostToken = async () =>
  new SignJWT({ role: 'owner', account_id: 'acct_demo_42' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('user_demo_1')
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode(SECRET));

const contextFor = (route, title, step, state = { plan: 'Growth' }) => ({
  product: 'onboarding',
  module: 'example',
  page: { route, title },
  flow: { name: 'client-onboarding', step, totalSteps: 4 },
  user: { id: 'user_demo_1', role: 'owner', locale: 'en-US' },
  state,
});

async function chat({ token, message, context, sessionId }) {
  const response = await fetch(`${GATEWAY}/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ product: 'onboarding', message, context, ...(sessionId ? { sessionId } : {}) }),
  });

  if (!response.ok) return { status: response.status, chunks: [], text: '', sessionId: undefined };

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const chunks = [];

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      const raw = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      for (const line of raw.split('\n')) {
        if (line.startsWith('data:')) chunks.push(JSON.parse(line.slice(5).trim()));
      }
      boundary = buffer.indexOf('\n\n');
    }
  }

  return {
    status: response.status,
    chunks,
    text: chunks.filter((c) => c.type === 'token').map((c) => c.data ?? '').join(''),
    sessionId: chunks.at(-1)?.sessionId,
  };
}

const health = await (await fetch(`${GATEWAY}/healthz`)).json();
check('healthz reports ok', health.status === 'ok', JSON.stringify(health));
check('onboarding product is registered', health.products.includes('onboarding'));
check('knowledge corpus loaded at boot', typeof health.knowledgeEntries === 'number' && health.knowledgeEntries > 0, JSON.stringify(health));

const unauthorized = await fetch(`${GATEWAY}/v1/chat`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ product: 'onboarding', message: 'hi', context: contextFor('/x', 'X', 'x') }),
});
check('chat rejects a request with no host token', unauthorized.status === 401, `got ${unauthorized.status}`);

const token = await hostToken();

const turn1 = await chat({
  token,
  message: 'What do I need to finish on this step?',
  context: contextFor('/onboarding/package', 'Pick a package', 'package', { plan: 'Growth', selectedPlan: 'Growth' }),
});
check('turn 1 streams a reply', turn1.text.length > 0, `status ${turn1.status}`);
check('turn 1 returns a session id', Boolean(turn1.sessionId));
check('snapshot reached the assistant (page title in reply)', turn1.text.includes('Pick a package') || turn1.text.includes('Growth'), turn1.text);

const turn2 = await chat({
  token,
  sessionId: turn1.sessionId,
  message: 'And now?',
  context: contextFor('/onboarding/contract', 'Sign your contract', 'contract', { plan: 'Growth', contractStatus: 'pending_signature' }),
});
check('turn 2 continues the same session', turn2.sessionId === turn1.sessionId);
check('live delta was injected after the route change', /just (moved|landed)/.test(turn2.text), turn2.text);
check('assistant sees the new page', turn2.text.includes('Sign your contract') || turn2.text.includes('Agreement'), turn2.text);

const turn3 = await chat({
  token,
  sessionId: turn1.sessionId,
  message: 'This is about my billing — can I talk to a person?',
  context: contextFor('/onboarding/contract', 'Sign your contract', 'contract', { plan: 'Growth' }),
});
const escalation = turn3.chunks.find((c) => c.type === 'escalated');
check('asking for a human emits an escalated frame', Boolean(escalation), JSON.stringify(turn3.chunks.slice(-3)));
check('escalation carries a hand-off message', Boolean(escalation?.data));

const toolResponse = await fetch(`${GATEWAY}/v1/tools/get_context`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(TOOL_SECRET ? { 'x-vapi-secret': TOOL_SECRET } : {}) },
  body: JSON.stringify({
    message: {
      type: 'tool-calls',
      chat: { id: 'chat_smoke', assistantOverrides: { variableValues: { 'agentkit.sessionId': turn1.sessionId } } },
      toolCallList: [{ id: 'call_1', function: { name: 'get_context', arguments: {} } }],
    },
  }),
});
const toolBody = await toolResponse.json();
const toolResult = JSON.parse(toolBody.results?.[0]?.result ?? '{}');
check('get_context resolves the session and returns fixtures', toolResult.plan === 'Growth', JSON.stringify(toolBody));
check('get_context uses the verified account, not model input', toolResult.accountId === 'acct_demo_42', JSON.stringify(toolResult));

const knowledgeResponse = await fetch(`${GATEWAY}/v1/tools/search_knowledge`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(TOOL_SECRET ? { 'x-vapi-secret': TOOL_SECRET } : {}) },
  body: JSON.stringify({
    message: {
      type: 'tool-calls',
      toolCallList: [{
        id: 'call_kb',
        function: {
          name: 'search_knowledge',
          arguments: { query: 'how do I find my Google Ads Customer ID', domain: 'onboarding' },
        },
      }],
    },
  }),
});
const knowledgeBody = await knowledgeResponse.json();
const knowledgeResult = JSON.parse(knowledgeBody.results?.[0]?.result ?? '{}');
check('search_knowledge returns matching chunks', knowledgeResult.chunks?.length > 0, JSON.stringify(knowledgeBody));
check(
  'search_knowledge finds Google Ads CID entry',
  knowledgeResult.chunks?.[0]?.title?.includes('Google Ads Customer ID'),
  JSON.stringify(knowledgeResult.chunks?.[0]),
);
check(
  'search_knowledge resolves access email placeholder',
  !JSON.stringify(knowledgeResult).includes('[onboarding access email]'),
  JSON.stringify(knowledgeResult),
);
check(
  'search_knowledge includes ads.google.com reference',
  knowledgeResult.chunks?.[0]?.body?.includes('ads.google.com'),
  knowledgeResult.chunks?.[0]?.body,
);

const turnKb = await chat({
  token,
  sessionId: turn1.sessionId,
  message: 'How do I find my Google Ads Customer ID?',
  context: contextFor('/onboarding/package', 'Pick a package', 'package', { plan: 'Growth' }),
});
check('mock chat answers a knowledge question', turnKb.text.includes('Google Ads'), turnKb.text);
check('mock chat includes CID location hint', /\btop right\b/i.test(turnKb.text) || turnKb.text.includes('ads.google.com'), turnKb.text);

const escalateResponse = await fetch(`${GATEWAY}/v1/tools/escalate_human`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(TOOL_SECRET ? { 'x-vapi-secret': TOOL_SECRET } : {}) },
  body: JSON.stringify({
    message: {
      type: 'tool-calls',
      chat: { id: 'chat_smoke', assistantOverrides: { variableValues: { 'agentkit.sessionId': turn1.sessionId } } },
      toolCallList: [{ id: 'call_2', function: { name: 'escalate_to_human', arguments: { reason: 'Billing dispute' } } }],
    },
  }),
});
const escalateBody = await escalateResponse.json();
check('escalate_to_human tool returns a relay message', typeof escalateBody.results?.[0]?.result === 'string', JSON.stringify(escalateBody));

const webhook = await fetch(`${GATEWAY}/v1/vapi/webhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ message: { type: 'end-of-call-report', chat: { id: 'chat_smoke' } } }),
});
check('webhook accepts events', webhook.ok);

const crossUser = await chat({
  token: await new SignJWT({ role: 'owner' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('user_someone_else')
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(new TextEncoder().encode(SECRET)),
  sessionId: turn1.sessionId,
  message: 'What did they just ask you?',
  context: contextFor('/onboarding/contract', 'Sign your contract', 'contract', { plan: 'Growth' }),
});
check('another user cannot resume the session', crossUser.sessionId !== turn1.sessionId, crossUser.sessionId);

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
