#!/usr/bin/env node
/**
 * Adds one Gateway server tool (schema from the contract) to every assistant in
 * a Vapi Squad — or to listed assistants — without touching their prompts.
 *
 *   pnpm build
 *   VAPI_PRIVATE_KEY=... node apps/gateway/vapi/add-tool.mjs get_support_history --squad <squadId>
 *   VAPI_PRIVATE_KEY=... node apps/gateway/vapi/add-tool.mjs get_support_history --assistant <id> [--assistant <id>]
 *   ... --dry-run    # print what would change, change nothing
 *
 * The tool's server settings (URL host, secret or credential, headers) are
 * copied from a Gateway tool the assistants already use (any server URL
 * containing /v1/tools/), so the new tool authenticates exactly like the
 * existing ones. Set GATEWAY_PUBLIC_URL to override the host.
 * Idempotent: an assistant that already has a tool with this name is skipped.
 */
import { toolDefinitions } from '@ignite/agent-contract';

const { VAPI_PRIVATE_KEY, VAPI_API_BASE_URL = 'https://api.vapi.ai', GATEWAY_PUBLIC_URL } = process.env;

const argv = process.argv.slice(2);
const toolName = argv[0];
const dryRun = argv.includes('--dry-run');
const flagValues = (flag) => argv.flatMap((arg, i) => (arg === flag && argv[i + 1] ? [argv[i + 1]] : []));

const fail = (message) => {
  console.error(`\n✗ ${message}\n`);
  process.exit(1);
};

if (!VAPI_PRIVATE_KEY) fail('VAPI_PRIVATE_KEY is required.');
if (!toolName || !toolDefinitions[toolName]) {
  fail(`Usage: add-tool.mjs <tool> --squad <id> | --assistant <id>. Known tools: ${Object.keys(toolDefinitions).join(', ')}`);
}

async function vapi(method, path, body) {
  const response = await fetch(`${VAPI_API_BASE_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${VAPI_PRIVATE_KEY}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  if (!response.ok) fail(`Vapi ${method} ${path} → ${response.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}

let assistantIds = flagValues('--assistant');
for (const squadId of flagValues('--squad')) {
  const squad = await vapi('GET', `/squad/${squadId}`);
  const members = (squad.members ?? []).map((m) => m.assistantId).filter(Boolean);
  if ((squad.members ?? []).some((m) => !m.assistantId)) {
    console.warn('! Squad has inline (transient) members — those must be edited in the dashboard.');
  }
  assistantIds.push(...members);
}
assistantIds = [...new Set(assistantIds)];
if (assistantIds.length === 0) fail('No assistants found. Pass --squad <id> or --assistant <id>.');

const assistants = await Promise.all(assistantIds.map((id) => vapi('GET', `/assistant/${id}`)));

/** Resolve each assistant's tools (inline + referenced by id) to find names and a Gateway server config. */
const toolCache = new Map();
async function toolsOf(assistant) {
  const inline = assistant.model?.tools ?? [];
  const referenced = await Promise.all(
    (assistant.model?.toolIds ?? []).map(async (id) => {
      if (!toolCache.has(id)) toolCache.set(id, await vapi('GET', `/tool/${id}`));
      return toolCache.get(id);
    }),
  );
  return [...inline, ...referenced];
}

const toolsByAssistant = new Map();
for (const assistant of assistants) toolsByAssistant.set(assistant.id, await toolsOf(assistant));

const gatewayTool = [...toolsByAssistant.values()].flat().find((t) => typeof t.server?.url === 'string' && t.server.url.includes('/v1/tools/'));
if (!gatewayTool && !GATEWAY_PUBLIC_URL) fail('No existing Gateway tool found to copy server settings from. Set GATEWAY_PUBLIC_URL.');

const base = GATEWAY_PUBLIC_URL?.replace(/\/$/, '') ?? gatewayTool.server.url.replace(/\/v1\/tools\/.*$/, '');
const { url: _ignored, ...serverRest } = gatewayTool?.server ?? {};
const server = { ...serverRest, url: `${base}/v1/tools/${toolName}` };

const pending = assistants.filter((a) => !toolsByAssistant.get(a.id).some((t) => t.function?.name === toolName));
for (const a of assistants) {
  const has = !pending.includes(a);
  console.log(`${has ? '·' : '+'} ${a.name ?? a.id} (${a.id})${has ? ' — already has ' + toolName : ''}`);
}
console.log(`  server: ${server.url}${server.credentialId ? ' (credential ' + server.credentialId + ')' : server.secret ? ' (shared secret)' : ''}`);

if (pending.length === 0) {
  console.log('\nNothing to do.\n');
  process.exit(0);
}
if (dryRun) {
  console.log('\n--dry-run: no changes made.\n');
  process.exit(0);
}

const created = await vapi('POST', '/tool', { type: 'function', function: toolDefinitions[toolName], server });
console.log(`\nCreated tool ${created.id} (${toolName})`);

for (const assistant of pending) {
  const model = { ...assistant.model, toolIds: [...new Set([...(assistant.model?.toolIds ?? []), created.id])] };
  await vapi('PATCH', `/assistant/${assistant.id}`, { model });
  console.log(`✓ Added to ${assistant.name ?? assistant.id}`);
}
console.log('\nDone. Prompts were not changed — the tool description tells the model when to call it.\n');
