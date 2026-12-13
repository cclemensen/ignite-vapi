import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import Fastify from 'fastify';
import { canRetrieveOperational, env, isOnboardingAssistant } from '../src/env.js';
import { loadKnowledge } from '../src/knowledge.js';
import { registerToolRoutes } from '../src/routes/tools.js';
import { createSession } from '../src/sessions.js';
import type { RegisteredProduct } from '../src/registry.js';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE_DIR = resolve(here, 'fixtures/knowledge');
const toolHeaders = (): Record<string, string> => ({
  'content-type': 'application/json',
  ...(env.VAPI_TOOL_SECRET ? { 'x-relay-secret': env.VAPI_TOOL_SECRET } : {}),
});

describe('knowledge access control helpers', () => {
  test('operational access is denied when the allowlist is empty', () => {
    assert.equal(canRetrieveOperational(undefined), false);
    assert.equal(canRetrieveOperational('asst_anything'), false);
  });

  test('onboarding default requires an allowlisted assistant id', () => {
    assert.equal(isOnboardingAssistant(undefined), false);
    assert.equal(isOnboardingAssistant('asst_anything'), false);
  });
});

describe('search_knowledge server-side operational gate', () => {
  const app = Fastify({ logger: false });
  before(async () => {
    app.decorate(
      'registry',
      new Map<string, RegisteredProduct>([
        [
          'rallio',
          {
            product: 'rallio',
            assistantId: 'asst_rallio_test',
            tools: ['search_knowledge'],
            knowledgeCorpora: ['universal'],
            features: { voice: true, escalation: true, supportHistory: true, relatedIssues: true, sourceReferences: true, accountData: false, phone: false },
          } as RegisteredProduct,
        ],
      ]),
    );
    await loadKnowledge({ dir: FIXTURE_DIR, includeDemo: false, includeDraft: false, includeProposed: false });
    await registerToolRoutes(app);
    await app.ready();
  });
  after(async () => {
    await app.close();
  });

  test('rejects operational retrieval when the assistant is not allowlisted', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/tools/search_knowledge',
      headers: toolHeaders(),
      payload: {
        message: {
          assistant: { id: 'asst_unauthorized' },
          toolCallList: [{ id: '1', function: { name: 'search_knowledge', arguments: { query: 'lead dispute approval', knowledge_type: 'operational' } } }],
        },
      },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json() as { results: Array<{ result: string }> };
    const data = JSON.parse(body.results[0]!.result) as { chunks: unknown[]; operationalAccessDenied?: boolean };
    assert.equal(data.operationalAccessDenied, true);
    assert.deepEqual(data.chunks, []);
  });

  test('defaults to support domain so onboarding is not returned', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/tools/search_knowledge',
      headers: toolHeaders(),
      payload: { arguments: { query: 'google ads customer id' } },
    });
    const data = JSON.parse((res.json() as { results: Array<{ result: string }> }).results[0]!.result) as {
      chunks: Array<{ domain?: string; body: string }>;
    };
    assert.ok(data.chunks.every((c) => c.domain !== 'onboarding'));
    assert.ok(!data.chunks.some((c) => c.body.startsWith('ONBOARDING')));
  });

  test('a rallio session only searches its allowlisted corpus', async () => {
    const session = createSession('rallio', { userId: 'sim_user_rallio_allowlist' });
    const res = await app.inject({
      method: 'POST',
      url: '/v1/tools/search_knowledge',
      headers: toolHeaders(),
      payload: {
        sessionId: session.id,
        arguments: { query: 'submit a lead dispute', brand: 'five-star-rated' },
      },
    });
    assert.equal(res.statusCode, 200);
    const data = JSON.parse((res.json() as { results: Array<{ result: string }> }).results[0]!.result) as {
      chunks: Array<{ body: string }>;
    };
    assert.ok(data.chunks.length > 0);
    assert.ok(data.chunks.every((c) => c.body.startsWith('UNIVERSAL')));
    assert.ok(!data.chunks.some((c) => c.body.startsWith('FSR-ONLY') || c.body.startsWith('BPR-ONLY')));
  });
});
