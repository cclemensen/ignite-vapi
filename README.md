# AgentKit — page-aware chat agent on Vapi (crawl phase)

A reusable wrapper around Vapi so any company SaaS surface — Onboarding first, then Rallio, then
EverConnect — can add a page-aware support agent by implementing **one contract** and mounting
**one widget**.

This repo is the **crawl**: chat only, proxied through our own Gateway, with a "talk to a person"
safety valve. Voice, real human routing, and UI actions are later phases and are deliberately not
implemented — only seamed. See `AgentKit-Design-Doc.md` for the full plan.

```
Browser (host SaaS app)
  └─ @ignite/agent-sdk ......... chat widget + PageContextProvider
        │  POST /v1/chat  (host session JWT, PageContext, message)  ← SSE reply
        ▼
  Agent Gateway (self-hosted) .. verifies host JWT, holds the Vapi key,
        │                        registry of products/assistants/prompts,
        │                        server tools, escalation router
        ▼
  Vapi Chat API ................ permanent assistant + per-turn variableValues
        └─ server tools ──────►  Gateway: get_context, escalate_to_human
```

The browser never receives a Vapi key or token, and never talks to Vapi.

## Quick start (no Vapi key needed)

```bash
corepack enable pnpm
pnpm install
cp .env.example .env          # ships with VAPI_MOCK=true
pnpm build

pnpm dev:gateway              # terminal 1 → http://localhost:8787
pnpm dev:demo                 # terminal 2 → http://localhost:5173
```

Open the demo, click **Ask for help**, and:

- ask "what do I need to finish on this step?" — the reply names the page you're on (snapshot)
- switch to **Review and sign your contract**, then ask "and now?" — the reply shows the agent was
  told you moved (live delta)
- ask for a person — the escalation banner appears and the Gateway logs/posts the hand-off

`VAPI_MOCK=true` serves scripted replies that read the same `variableValues` a real assistant would,
so the whole loop is exercisable without a Vapi account. Flip it off once you have an assistant ID.

Run the end-to-end checks against a running Gateway:

```bash
pnpm smoke
```

## Going live on Vapi

1. Create an assistant in the Vapi dashboard and paste in `apps/gateway/prompts/onboarding.md`.
2. Register two server tools pointing at your Gateway, both sending the `x-vapi-secret` header
   with `VAPI_TOOL_SECRET`:
   - `get_context` → `POST https://<gateway>/v1/tools/get_context`
   - `escalate_to_human` → `POST https://<gateway>/v1/tools/escalate_to_human`
   Tool argument schemas live in `toolDefinitions` in `packages/contract`.
3. Point the assistant's server URL at `POST https://<gateway>/v1/vapi/webhook`.
4. Put the assistant ID in `apps/gateway/registry/onboarding.json`, set `VAPI_PRIVATE_KEY`, and set
   `VAPI_MOCK=false`.

Each environment (`dev` / `uat` / `prod`) gets its own key, assistant ID, and `ALLOWED_ORIGINS`.

## Adopting it in a new product

Three steps, no rebuild:

1. **Map your app to the contract.** Turn your router + session into a `PageContext`.
2. **Add a registry entry.** Drop `apps/gateway/registry/<product>.json` next to the onboarding one,
   with its assistant ID and prompt reference.
3. **Mount the widget.**

```tsx
import { AgentWidget, PageContextProvider, useCreateAgent } from '@ignite/agent-sdk/react';

const agent = useCreateAgent({
  gatewayUrl: 'https://gateway.example.com',
  getHostToken: () => session.jwt,   // reuse the host app's identity
  product: 'rallio',
});

<PageContextProvider agent={agent} context={{
  product: 'rallio',
  module: 'leads',
  page: { route: '/leads/inbox', title: 'Lead inbox' },
  entity: { type: 'lead', id: lead.id, label: lead.name },
  user: { id: user.id, role: user.role },
  state: { activeTab, unsavedChanges },   // small, whitelisted, non-sensitive
}}>
  <AgentWidget />
</PageContextProvider>
```

Framework-agnostic hosts use `createAgent(...)`, then `agent.setPageContext(ctx)` and
`agent.mountWidget(el)` directly.

## How context reaches the agent

| Channel | When | Mechanism | Status |
|---|---|---|---|
| **Snapshot** — who/where/what | Every turn | `assistantOverrides.variableValues`, templated into the prompt | shipped |
| **Live delta** — what just changed | On route/state change | `system` message prepended to the turn's input | shipped |
| **Authoritative / sensitive fetch** | On demand | `get_context` server tool, keyed on the verified session | shipped (mock data) |
| **Act on the UI** | On demand | client-side tools in the browser | LATER (actions) |

Sensitive data is never templated into the prompt. It is reachable only through Gateway server
tools, gated by the caller's verified identity.

## Repo layout

| Path | What it is |
|---|---|
| `packages/contract` | The canonical `PageContext`, wire shapes, tool schemas, and context→prompt helpers. Zero runtime deps besides zod. **The only definition of `PageContext`** — Gateway and SDK both import it. |
| `apps/gateway` | Self-hostable Fastify service: chat proxy, server tools, webhooks, registry, escalation router. |
| `apps/gateway/registry/*.json` | One file per product: assistant ID, prompt reference, tools, escalation channel. |
| `apps/gateway/prompts/*.md` | Versioned system-prompt templates (source of truth for what's pasted into Vapi). |
| `packages/agent-sdk` | Frontend SDK: core client + chat widget + React bindings. No Vapi SDK, no tokens. |
| `examples/onboarding-demo` | Vite React host wiring two onboarding routes to the contract. |
| `scripts/smoke.mjs` | End-to-end checks for the acceptance criteria. |

### Gateway endpoints

| Endpoint | Purpose |
|---|---|
| `POST /v1/chat` | Verifies the host JWT, injects context, proxies to Vapi, streams `ChatChunk` SSE frames back. |
| `POST /v1/tools/get_context` | Vapi server tool. Returns authoritative account data for the verified session (fixtures in the crawl). |
| `POST /v1/tools/escalate_human` | Vapi server tool (also aliased at `/escalate_to_human`). Routes the hand-off and returns a line the agent relays. |
| `POST /v1/vapi/webhook` | Vapi events (transcripts, reports, tool-call notifications). Logged; handlers are stubs. |
| `GET /healthz` | Liveness, registered products, session count, live-vs-mock. |

## Security model

- **Identity is the host app's.** The SDK forwards the host session JWT; the Gateway verifies it
  (RS256 via `HOST_JWT_PUBLIC_KEY`, or HS256 via `HOST_JWT_SECRET` for local hosts) and derives
  `user.id` / `account.id` / `role`. Anything the browser claims about the user in `PageContext` is
  overwritten with the verified values, and the agent never takes the user's word for who they are.
- **Sessions are identity-scoped.** A session id is only resumable by the user who created it.
- **`VAPI_PRIVATE_KEY` lives only in the Gateway.** It appears in no SDK or demo code path.
- **Server tools** authenticate with `VAPI_TOOL_SECRET` (constant-time comparison) and resolve the
  session from Gateway-written `variableValues`, never from model-supplied arguments.
- **The agent answers only.** The prompt forbids claiming to act, and no write path exists yet.
- `NODE_ENV=production` refuses to boot with dev shortcuts (mock mode, missing secrets); in
  development the same gaps are logged as warnings.

## Deploying the Gateway

Containerized, config by environment, no dependency on Rallio/EverConnect infrastructure:

```bash
docker compose up --build        # reads .env, serves :8787
```

Or build directly for any container host (Render, Fly, ECS, Cloud Run):

```bash
docker build -f apps/gateway/Dockerfile -t agentkit-gateway .
docker run -p 8787:8787 --env-file .env agentkit-gateway
```

Set `ALLOWED_ORIGINS` to the host app's real origin, terminate TLS at the platform edge, and point
`/healthz` at your load balancer's health check. The registry and prompt files ship inside the image.

## Known limits in the crawl

- **Sessions are in-memory**, so a Gateway restart drops conversation history and multi-instance
  deploys need sticky sessions. `apps/gateway/src/sessions.ts` is the only module to swap for Redis.
- **`get_context` returns fixtures.** Real onboarding/Rallio data sources plug into
  `apps/gateway/src/tools.ts` and nothing else changes.
- **Prompt sync is manual.** `prompts/onboarding.md` is the source of truth but must be pasted into
  the Vapi assistant; prompt versioning through the API comes with Phase 2.
- **Escalation is log-only for now.** The demo uses an in-memory mock team inbox; ticket and live-agent queue routes slot into `escalationRouter` when ready.
- Continuous sessions across `app1`/`app2` (Rallio ↔ EverConnect) are not addressed yet.

## What is intentionally absent

No voice channel, no `@vapi-ai/web`, no browser-side Vapi tokens, no client-side UI-action tools, no
live-agent queue. Where those attach, the code says so: search for `LATER (voice)` and
`LATER (actions)`.
