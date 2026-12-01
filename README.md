# AgentKit — page-aware support agent on Vapi (POC)

A reusable wrapper around Vapi so any company SaaS surface — Onboarding first, then Rallio, then
EverConnect — can add a page-aware support agent by implementing **one contract** and mounting
**one widget**.

This repo is a **proof of concept** of the end-to-end loop: page-aware chat and browser voice,
brand-filtered knowledge retrieval, read-only Rallio account context, a Vapi Squad, and human
handoff into Intercom (TEST workspace). UI actions and write paths are deliberately not
implemented — only seamed. See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the system
architecture, production considerations, and open engineering decisions, and
`AgentKit-Design-Doc.md` for the original plan.

```
Browser (host SaaS app)
  └─ @ignite/agent-sdk ......... chat + voice widget, PageContextProvider
        │  POST /v1/chat          (host JWT, PageContext, message)  ← SSE reply
        │  POST /v1/voice/session (host JWT, PageContext)           ← voice boot
        ▼
  Agent Gateway (self-hosted) .. verifies host JWT, holds the Vapi keys,
        │                        product registry, knowledge index,
        │                        server tools, escalation router
        ▼
  Vapi Chat API / Web calls .... assistant or Squad + per-turn variableValues
        └─ server tools ──────►  Gateway: search_knowledge, get_context,
                                 query_rallio_account, escalate_to_human
  Intercom (TEST) ◄──────────── handoff opens a conversation; teammate replies relay back
```

The Vapi private key never reaches the browser. Chat never talks to Vapi from the browser; voice
uses `@vapi-ai/web`, with call creation proxied through the Gateway so the browser authenticates
with the host JWT rather than a Vapi key.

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

Checks:

```bash
pnpm typecheck                # all packages
pnpm test                     # Gateway unit/integration tests, retrieval-quality baseline, sync scripts
pnpm smoke                    # end-to-end against a running Gateway (VAPI_MOCK=true)
```

## Going live on Vapi

1. Create the assistant and its server tools with `apps/gateway/vapi/create-assistant.mjs` (see
   `apps/gateway/vapi/README.md`). Tools call back to the Gateway with `VAPI_TOOL_SECRET`; argument
   schemas live in `toolDefinitions` in `packages/contract`.
2. Optionally set `VAPI_SQUAD_ID` to answer chat and voice with a Squad (Router + specialists).
   Squad members, prompts, and the handoff matrix are configured in the Vapi dashboard.
3. Point the assistant's server URL at `POST https://<gateway>/v1/vapi/webhook`.
4. Put the assistant ID in `apps/gateway/registry/onboarding.json`, set `VAPI_PRIVATE_KEY` (plus
   `VAPI_PUBLIC_KEY` for voice), and set `VAPI_MOCK=false`.

Each environment (`dev` / `uat` / `prod`) gets its own key, assistant ID, and `ALLOWED_ORIGINS`.
Hosted deploys use `render.yaml`; see `DEPLOY.md`.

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
| **Authoritative / sensitive fetch** | On demand | `get_context`, `query_rallio_account` server tools, keyed on the verified session | shipped (page context + read-only Rallio) |
| **Help content** | On demand | `search_knowledge` over the markdown corpus in `knowledge/` (see `knowledge/SCHEMA.md`) | shipped |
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
| `packages/agent-sdk` | Frontend SDK: core client, chat + voice widget, React bindings. Never holds a Vapi private key. |
| `knowledge/` | Markdown knowledge corpus with per-folder metadata (`_corpus.json`); indexed by the Gateway at boot. |
| `scripts/sync-*.mjs` | Help-center → markdown sync (run monthly by `.github/workflows/sync-knowledge.yml`). |
| `examples/onboarding-demo` | Vite React host: onboarding walkthrough, agent-only demo, simulated profiles. |
| `scripts/smoke.mjs` | End-to-end checks for the acceptance criteria. |

### Gateway endpoints

| Endpoint | Purpose |
|---|---|
| `POST /v1/chat` | Verifies the host JWT, injects context, proxies to Vapi, streams `ChatChunk` SSE frames back. During a live handoff, relays the message to Intercom instead. |
| `POST /v1/voice/session` | Verifies the host JWT and returns the voice boot payload (Gateway proxy URL, or a public-scoped Vapi JWT). |
| `POST /v1/voice/proxy/call/web` · `POST /v1/voice/link` | Vapi web-call proxy (host JWT in, Vapi public key out) and call-id → session linking for mid-call tools. |
| `POST /v1/tools/search_knowledge` | Brand- and domain-filtered knowledge retrieval. Operational content requires an allowlisted assistant. |
| `POST /v1/tools/get_context` | Page context and identity snapshot for the verified session. |
| `POST /v1/tools/query_rallio_account` | Read-only Rallio lookup for the session's own account. |
| `POST /v1/tools/escalate_to_human` | Routes the handoff (aliases: `/escalate_human`, `/handoff_to_human`) and returns a line the agent relays. |
| `POST /v1/tools/get_client_performance` | Performance summary for the session's account (fixture data). |
| `POST /v1/intercom/webhook` | Intercom → chat: signed teammate replies and conversation close. |
| `GET /v1/sessions/:id/support-messages` | Widget polls for teammate replies (host JWT, own session only). |
| `POST /v1/vapi/webhook` | Vapi events (transcripts, reports, tool-call notifications). Logged; handlers are stubs. |
| `GET /api/session` · `/v1/demo/*` | Demo-only: simulated host JWT mint and mock team inbox. |
| `GET /healthz` | Liveness, registered products, session count, knowledge stats, live-vs-mock. |

## Security model

- **Identity is the host app's.** The SDK forwards the host session JWT; the Gateway verifies it
  (RS256 via `HOST_JWT_PUBLIC_KEY`, or HS256 via `HOST_JWT_SECRET` for local hosts) and derives
  `user.id` / `account.id` / `role`. Anything the browser claims about the user in `PageContext` is
  overwritten with the verified values, and the agent never takes the user's word for who they are.
- **Sessions are identity-scoped.** A session id is only resumable by the user who created it.
- **`VAPI_PRIVATE_KEY` lives only in the Gateway.** It appears in no SDK or demo code path.
- **Server tools** authenticate with `VAPI_TOOL_SECRET` (constant-time comparison) and resolve the
  session from Gateway-written `variableValues`, never from model-supplied arguments. Account-scoped
  tools read `accountId` from the verified session only.
- **Knowledge gates are enforced in the Gateway, not the prompt.** Brand is a content filter, never
  authorization; draft, proposed, and demo content cannot load in production.
- **Intercom webhooks** are verified with the app's HMAC signature (`INTERCOM_CLIENT_SECRET`).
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

## Known limits of the POC

- **Sessions are in-memory**, so a Gateway restart drops conversation history and the Render
  service runs a single instance. `apps/gateway/src/sessions.ts` is the only module to swap for a
  shared store.
- **The demo mints its own identities.** `GET /api/session` signs simulated host JWTs so the demo
  works without a real IdP. It is off unless `DEMO_SESSION_ENABLED` is set (default: dev/test only).
  Minted tokens carry `simulated: true` with `sim_*` user and account ids; the Gateway rejects them
  once the flag is off and never matches them to a real Intercom contact. Keep the flag off once a
  real host app issues identity.
- **Voice calls are created by the Gateway.** The voice proxy builds the Vapi `call/web` body from
  the session's server-side boot (assistant/squad and `variableValues`), so the browser cannot pick
  the agent or rewrite the session id. Voice tool calls resolve only by the Gateway-linked call id.
- **Tool callbacks use a shared secret** without replay protection or per-tenant binding beyond the
  session id.
- **The Rallio adapter's endpoint and response shape are placeholders** (`adapters/rallio.ts`) until
  the real API is confirmed. `get_context` is a passthrough over page context; client performance
  is fixture data.
- **Agent configuration lives in the Vapi dashboard.** `prompts/onboarding.md` is versioned here,
  but Squad members and handoff rules are not yet managed as code.
- **Intercom runs against the Rallio [TEST] workspace.** Ticket and live-agent queue routes slot
  into `escalationRouter`; without Intercom configured, escalations are logged.
- Continuous sessions across `app1`/`app2` (Rallio ↔ EverConnect) are not addressed yet.

## What is intentionally absent

No client-side UI-action tools and no write paths into any system of record. Where actions attach,
the code says so: search for `LATER (actions)`.
