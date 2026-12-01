#!/usr/bin/env node
/**
 * Create (or update) the AgentKit onboarding assistant in Vapi.
 *
 * The permanent Vapi assistant is the source of the system prompt + tools; the
 * Gateway only feeds it `variableValues` per turn. This script builds that
 * assistant from the prompt file already in the repo (no copy-paste drift) and
 * wires the server tools to your Gateway's PUBLIC url. Run `pnpm build` first
 * so the contract package (tool schemas) is compiled.
 *
 * Usage:
 *   # create a new assistant
 *   node apps/gateway/vapi/create-assistant.mjs
 *   # update an existing one
 *   VAPI_ASSISTANT_ID=asst_123 node apps/gateway/vapi/create-assistant.mjs
 *
 * Required env (read from the shell; this script does not load .env files):
 *   VAPI_PRIVATE_KEY        server-side Vapi key
 *   GATEWAY_PUBLIC_URL      where Vapi can reach your Gateway (deploy or tunnel;
 *                           e.g. https://abc123.ngrok.app — NOT localhost)
 *   VAPI_TOOL_SECRET        shared secret sent to the tool endpoints (x-vapi-secret)
 * Optional:
 *   VAPI_API_BASE_URL       defaults to https://api.vapi.ai
 *   VAPI_MODEL_PROVIDER     defaults to 'openai'   (swap to 'anthropic' etc.)
 *   VAPI_MODEL              defaults to 'gpt-4o'   (or 'claude-3-5-sonnet-20241022')
 *   VAPI_ASSISTANT_ID       if set, PATCH that assistant instead of creating
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toolDefinitions } from '@ignite/agent-contract';

const here = dirname(fileURLToPath(import.meta.url));
const promptPath = join(here, '..', 'prompts', 'onboarding.md');

const {
  VAPI_PRIVATE_KEY,
  GATEWAY_PUBLIC_URL,
  VAPI_TOOL_SECRET,
  VAPI_API_BASE_URL = 'https://api.vapi.ai',
  VAPI_MODEL_PROVIDER = 'openai',
  VAPI_MODEL = 'gpt-4o',
  VAPI_ASSISTANT_ID,
} = process.env;

function fail(msg) {
  console.error(`\n✗ ${msg}\n`);
  process.exit(1);
}

if (!VAPI_PRIVATE_KEY) fail('VAPI_PRIVATE_KEY is required.');
if (!GATEWAY_PUBLIC_URL) fail('GATEWAY_PUBLIC_URL is required (a public URL Vapi can reach — deploy or ngrok, not localhost).');
if (!VAPI_TOOL_SECRET) fail('VAPI_TOOL_SECRET is required (must match the Gateway .env so tool calls authenticate).');

const systemPrompt = readFileSync(promptPath, 'utf8');
const base = GATEWAY_PUBLIC_URL.replace(/\/$/, '');

/** Schemas and descriptions come from the contract, so the assistant and the Gateway cannot drift. */
const toolPaths = {
  get_context: '/v1/tools/get_context',
  escalate_to_human: '/v1/tools/escalate_to_human',
  search_knowledge: '/v1/tools/search_knowledge',
  query_rallio_account: '/v1/tools/query_rallio_account',
  get_support_history: '/v1/tools/get_support_history',
};
const tools = Object.entries(toolPaths).map(([name, path]) => ({
  type: 'function',
  function: toolDefinitions[name],
  server: { url: `${base}${path}`, secret: VAPI_TOOL_SECRET },
}));

const payload = {
  name: 'AgentKit — Onboarding',
  /** Required for web/voice calls — without these the call connects but never speaks or listens. */
  voice: {
    provider: 'openai',
    voiceId: 'alloy',
  },
  transcriber: {
    provider: 'deepgram',
    model: 'nova-2',
    language: 'en-US',
  },
  firstMessage:
    "Hi — I'm your onboarding assistant. I can see you're on {{ page.title }}. What would you like help with?",
  firstMessageMode: 'assistant-speaks-first',
  model: {
    provider: VAPI_MODEL_PROVIDER,
    model: VAPI_MODEL,
    temperature: 0.4,
    messages: [{ role: 'system', content: systemPrompt }],
    tools,
  },
};

const isUpdate = Boolean(VAPI_ASSISTANT_ID);
const url = isUpdate ? `${VAPI_API_BASE_URL}/assistant/${VAPI_ASSISTANT_ID}` : `${VAPI_API_BASE_URL}/assistant`;

const res = await fetch(url, {
  method: isUpdate ? 'PATCH' : 'POST',
  headers: { Authorization: `Bearer ${VAPI_PRIVATE_KEY}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
});

const body = await res.json().catch(() => ({}));
if (!res.ok) fail(`Vapi ${res.status}: ${JSON.stringify(body)}`);

console.log(`\n✓ Assistant ${isUpdate ? 'updated' : 'created'}: ${body.id}`);
console.log(
  `  Model: ${VAPI_MODEL_PROVIDER}/${VAPI_MODEL}  ·  Voice: openai/alloy + deepgram  ·  Tools → ${base}`,
);
console.log('\nNext:');
console.log(`  1. Put this id in apps/gateway/registry/onboarding.json  →  "assistantId": "${body.id}"`);
console.log('  2. In apps/gateway/.env set VAPI_MOCK=false (plus VAPI_PRIVATE_KEY, VAPI_ORG_ID, VAPI_TOOL_SECRET).');
console.log('  3. Restart the Gateway. The demo now talks to a real agent.\n');
