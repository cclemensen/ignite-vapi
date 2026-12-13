#!/usr/bin/env node
/**
 * Create (or update) an AgentKit assistant in Vapi.
 *
 * The permanent Vapi assistant holds the system prompt and the Gateway server
 * tools. The Gateway only feeds `variableValues` per turn. This script builds
 * the assistant from the prompt file in the repo and wires those tools to the
 * Gateway's public URL. Run `pnpm build` first so the contract package (tool
 * schemas) is compiled.
 *
 * Usage:
 *   # onboarding assistant (default — the POC)
 *   node apps/gateway/vapi/create-assistant.mjs
 *   # Rallio launch assistant
 *   VAPI_PRODUCT=rallio node apps/gateway/vapi/create-assistant.mjs
 *   # update an existing one
 *   VAPI_PRODUCT=rallio VAPI_ASSISTANT_ID=asst_123 node apps/gateway/vapi/create-assistant.mjs
 *
 * On update, tools whose server URL is not this Gateway are kept. That is how
 * Rallio MCP tools attached in the Vapi dashboard survive a prompt push.
 *
 * Required env (read from the shell; this script does not load .env files):
 *   VAPI_PRIVATE_KEY        server-side Vapi key
 *   GATEWAY_PUBLIC_URL      where Vapi can reach your Gateway (deploy or tunnel;
 *                           e.g. https://abc123.ngrok.app — NOT localhost)
 *   VAPI_TOOL_SECRET        shared secret sent to the tool endpoints (x-vapi-secret)
 * Optional:
 *   VAPI_PRODUCT            'onboarding' (default) or 'rallio'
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

const {
  VAPI_PRIVATE_KEY,
  GATEWAY_PUBLIC_URL,
  VAPI_TOOL_SECRET,
  VAPI_PRODUCT = 'onboarding',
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

/** Gateway tool name → path. Descriptions come from the contract unless a profile overrides one. */
const toolPaths = {
  get_context: '/v1/tools/get_context',
  escalate_to_human: '/v1/tools/escalate_to_human',
  search_knowledge: '/v1/tools/search_knowledge',
  query_rallio_account: '/v1/tools/query_rallio_account',
  get_support_history: '/v1/tools/get_support_history',
};

const profiles = {
  onboarding: {
    name: 'AgentKit — Onboarding',
    promptFile: 'onboarding.md',
    registryFile: 'apps/gateway/registry/onboarding.json',
    firstMessage:
      "Hi — I'm your onboarding assistant. I can see you're on {{ page.title }}. What would you like help with?",
    toolNames: ['get_context', 'escalate_to_human', 'search_knowledge', 'query_rallio_account', 'get_support_history'],
    descriptions: {},
  },
  rallio: {
    name: 'Rallio Support',
    promptFile: 'rallio.md',
    registryFile: 'apps/gateway/registry/rallio.json',
    firstMessage:
      "Hi — I'm Rallio Support. I can help with the platform, or connect you with the team. What do you need?",
    toolNames: ['get_context', 'escalate_to_human', 'search_knowledge', 'get_support_history'],
    descriptions: {
      get_context:
        'Return the page the customer is on and their verified identity. Use this instead of asking who they are.',
      search_knowledge:
        'Search the Rallio Help Center for platform how-tos (posts, calendar, reviews, inbox, analytics, social accounts). Results are already limited to those articles. Use a specific query.',
    },
  },
};

const profile = profiles[VAPI_PRODUCT];
if (!profile) fail(`VAPI_PRODUCT must be one of: ${Object.keys(profiles).join(', ')}. Got "${VAPI_PRODUCT}".`);

const systemPrompt = readFileSync(join(here, '..', 'prompts', profile.promptFile), 'utf8');
const base = GATEWAY_PUBLIC_URL.replace(/\/$/, '');

function gatewayTool(name) {
  const path = toolPaths[name];
  const definition = toolDefinitions[name];
  if (!path || !definition) fail(`Unknown tool "${name}" on the ${VAPI_PRODUCT} profile.`);
  const description = profile.descriptions[name];
  return {
    type: 'function',
    function: description ? { ...definition, description } : definition,
    server: { url: `${base}${path}`, secret: VAPI_TOOL_SECRET },
  };
}

const gatewayTools = profile.toolNames.map(gatewayTool);

function toolServerUrl(tool) {
  const url = tool?.server?.url ?? tool?.function?.server?.url;
  return typeof url === 'string' ? url : '';
}

/** A tool this script owns. Anything else (Rallio MCP, dashboard tools) is kept on update. */
function isGatewayTool(tool) {
  const url = toolServerUrl(tool);
  return url.startsWith(`${base}/v1/tools/`);
}

async function vapi(method, path, body) {
  const res = await fetch(`${VAPI_API_BASE_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${VAPI_PRIVATE_KEY}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const parsed = await res.json().catch(() => ({}));
  if (!res.ok) fail(`Vapi ${res.status}: ${JSON.stringify(parsed)}`);
  return parsed;
}

const isUpdate = Boolean(VAPI_ASSISTANT_ID);
let preservedTools = [];
let toolIds;
if (isUpdate) {
  const existing = await vapi('GET', `/assistant/${VAPI_ASSISTANT_ID}`);
  const existingTools = Array.isArray(existing?.model?.tools) ? existing.model.tools : [];
  preservedTools = existingTools.filter((tool) => !isGatewayTool(tool));
  if (Array.isArray(existing?.model?.toolIds)) toolIds = existing.model.toolIds;
}

const model = {
  provider: VAPI_MODEL_PROVIDER,
  model: VAPI_MODEL,
  temperature: 0.4,
  messages: [{ role: 'system', content: systemPrompt }],
  tools: [...gatewayTools, ...preservedTools],
  ...(toolIds ? { toolIds } : {}),
};

const payload = {
  name: profile.name,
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
  firstMessage: profile.firstMessage,
  firstMessageMode: 'assistant-speaks-first',
  model,
};

const body = await vapi(isUpdate ? 'PATCH' : 'POST', isUpdate ? `/assistant/${VAPI_ASSISTANT_ID}` : '/assistant', payload);

console.log(`\n✓ Assistant ${isUpdate ? 'updated' : 'created'} (${VAPI_PRODUCT}): ${body.id}`);
console.log(
  `  Model: ${VAPI_MODEL_PROVIDER}/${VAPI_MODEL}  ·  Voice: openai/alloy + deepgram  ·  Gateway tools → ${base}`,
);
if (isUpdate) {
  console.log(`  Kept ${preservedTools.length} non-Gateway tool(s) already on the assistant (MCP and other dashboard tools).`);
}
console.log('\nNext:');
console.log(`  1. Put this id in ${profile.registryFile}  →  "assistantId": "${body.id}"`);
console.log('     On Render, set VAPI_ASSISTANT_ID to the same value. Do not set VAPI_SQUAD_ID for Rallio.');
console.log('  2. In apps/gateway/.env set VAPI_MOCK=false (plus VAPI_PRIVATE_KEY, VAPI_ORG_ID, VAPI_TOOL_SECRET).');
if (VAPI_PRODUCT === 'rallio') {
  console.log('  3. Attach Rallio MCP tools on this assistant in the Vapi dashboard. Re-running this script keeps them.');
}
console.log(`  ${VAPI_PRODUCT === 'rallio' ? '4' : '3'}. Restart the Gateway.\n`);
