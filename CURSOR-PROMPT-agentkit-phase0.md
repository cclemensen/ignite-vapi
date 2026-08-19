Scaffold **AgentKit — Crawl (chat-only)**: a self-hostable, page-aware **chat** support agent on Vapi, built as a reusable TypeScript monorepo. Chat is proxied through our own Gateway to Vapi's Chat API, so the browser never holds a Vapi key. Voice, real human-routing, and UI actions are explicitly out of scope for this build.

## Context

We're wrapping Vapi so any company SaaS surface (Onboarding first, then Rallio, then EverConnect) can add a page-aware chat agent by implementing one contract and mounting one widget. We're following crawl → walk → run: this build is the **crawl** — chat only, with a simple "talk to a person" safety valve. Later phases add real human routing (walk) and voice + UI actions (run).

Architecture for the crawl:

- Browser ⇄ **Gateway** (our self-hosted service) ⇄ **Vapi Chat API**. The Gateway holds the Vapi key and injects page context per turn. No Vapi token in the browser (that only arrives with voice, later).
- Identity comes from the **host app's existing session JWT**, which the SDK forwards to the Gateway.
- Page context reaches the agent two ways: a start-of-session **snapshot** via `variableValues`, and **live deltas** injected as a system message when the page/state changes.
- The Gateway also hosts Vapi **server tools** (`get_context` for authoritative data, `escalate_to_human` for the safety valve).

Do NOT build: the voice channel, `@vapi-ai/web` WebRTC calls, browser-side Vapi tokens/JWT minting, client-side UI-action tools, or a real live-agent queue. Leave clean seams for them but no implementation.

## Files to create

| Path | Action |
|------|--------|
| `packages/contract/src/index.ts` | **Create.** Canonical `PageContext` + tool schemas + shared types. Zero runtime deps. |
| `apps/gateway/` | **Create.** Self-hostable Node/TypeScript service (Fastify). Dockerized, env-config. Proxies chat to Vapi. |
| `apps/gateway/registry/onboarding.json` | **Create.** First product's assistant + prompt + tool registry entry. |
| `apps/gateway/prompts/onboarding.md` | **Create.** Shared system-prompt template (chat formatting). |
| `packages/agent-sdk/src/` | **Create.** Frontend SDK: chat widget, context injection, escalation, events. |
| `examples/onboarding-demo/` | **Create.** Minimal Vite React host wiring `PageContextProvider` + the chat widget. |
| root: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.env.example`, `docker-compose.yml`, `README.md` | **Create.** Monorepo wiring + one-command local run. |

## 1) `packages/contract` — the shared contract

No runtime deps (types + zod schemas only). This is the reuse core; both the Gateway and SDK import it so the schema can't drift.

```ts
export interface PageContext {
  product: string;                                   // 'onboarding' | 'rallio' | 'everconnect'
  module?: string;                                   // 'leads' | 'campaigns' | 'billing' | ...
  page: { route: string; title?: string };
  entity?: { type: string; id: string; label?: string };
  flow?: { name: string; step: string; totalSteps?: number };
  user: { id: string; role?: string; locale?: string };
  state?: Record<string, unknown>;                   // small, whitelisted, non-sensitive UI facts
  capabilities?: string[];                           // reserved for later (v-run actions)
}

export interface ChatRequest {
  product: string;
  sessionId?: string;        // omitted on first turn; returned by the Gateway to continue
  message: string;
  context: PageContext;      // current context sent every turn
}
export interface ChatChunk { type: 'token' | 'done' | 'escalated' | 'error'; sessionId: string; data?: string; }

export interface EscalationRequest { sessionId: string; product: string; reason: string; context: PageContext; transcript?: string; }
```

Also export zod schemas and `flattenContextToVariables(ctx): Record<string,string>` (dot-path keys, e.g. `flow.step`) and `renderContextDelta(ctx): string` (a one-paragraph system-message summary of the current page for live injection).

## 2) `apps/gateway` — self-hostable Gateway (chat proxy)

Node + TypeScript, Fastify, Dockerfile, `.env`-driven. No dependency on any Rallio/EverConnect infra. Endpoints:

- `POST /v1/chat` — the core. Verify the **host app JWT** (`Authorization` header) → derive `user.id`/`account.id`/`role`. Load the product's assistant from the registry. Call **Vapi's Chat API** (see docs.vapi.ai/chat) server-side with the `VAPI_PRIVATE_KEY`:
  - First turn (no `sessionId`): create a chat/session, pass `assistantId` and `assistantOverrides.variableValues = flattenContextToVariables(context)` (the snapshot). Return the new `sessionId`.
  - Subsequent turns: continue the session; if `context` changed since last turn, inject `renderContextDelta(context)` as a `system` message before the user message (the live delta).
  - **Stream** the assistant reply back to the browser as SSE (`ChatChunk` frames). Emit an `escalated` frame if the model calls `escalate_to_human`.
- `POST /v1/tools/get_context` — Vapi server-tool endpoint. Authenticate the Vapi request (shared secret), read identity from the signed session, return **mock** authoritative data for the crawl (e.g. `{ plan:'Pro', onboardingStep:'representatives', accountStatus:'active' }`). Real data sources are a later phase.
- `POST /v1/tools/escalate_human` — the safety valve. Log the escalation and post a formatted message to `SLACK_ESCALATION_WEBHOOK` (reason + `PageContext` + transcript). Return a short confirmation the agent can relay ("I've flagged this for a teammate…"). Keep the routing logic behind a small `escalationRouter` so a real queue can slot in later.
- `POST /v1/vapi/webhook` — receive Vapi events (transcript, end-of-chat report, tool-calls); verify signature; log. Stub handlers.
- `GET /healthz` — liveness.

Env (`.env.example`): `VAPI_PRIVATE_KEY`, `VAPI_ORG_ID`, `HOST_JWT_PUBLIC_KEY` (verify host tokens), `ALLOWED_ORIGINS` (CORS), `SLACK_ESCALATION_WEBHOOK`, `PORT`. Registry loaded from `registry/*.json`.

`registry/onboarding.json`:

```json
{
  "product": "onboarding",
  "assistantId": "REPLACE_WITH_VAPI_ASSISTANT_ID",
  "displayName": "Onboarding Assistant",
  "systemPromptRef": "prompts/onboarding.md",
  "tools": ["get_context", "escalate_to_human"],
  "escalation": { "channel": "slack" }
}
```

## 3) `apps/gateway/prompts/onboarding.md`

A chat system-prompt template using `{{product}}`, `{{page.title}}`, `{{flow.step}}`, `{{user.role}}`. Chat formatting: concise, markdown lists/links OK. Instruct the assistant to: answer from the page context + knowledge; call `get_context` for account/plan specifics; call `escalate_to_human` when the user asks for a person, on low confidence, or on sensitive/billing topics. **Answer-only** — it must never claim to perform actions in the product. (Leave a commented `{% if transport.conversationType == "voice" %}` branch as a placeholder for the later voice phase, but chat is the only path now.)

## 4) `packages/agent-sdk` — frontend chat SDK

Framework-agnostic core + a thin React binding. Public API:

```ts
const agent = createAgent({
  gatewayUrl: 'https://gateway.example.com',
  getHostToken: () => currentSessionJWT,   // reuse host identity
  product: 'onboarding',
});

agent.setPageContext(ctx: PageContext);     // call on mount + on every route/state change
agent.mountWidget(el);                       // renders the chat launcher + panel
agent.on('escalated' | 'error', handler);
```

Behavior:

- The widget is a text chat panel (message list + input + streaming render). On send, `POST /v1/chat` with `{ product, sessionId, message, context: currentContext }`, forwarding the host token; render streamed `ChatChunk` tokens.
- `setPageContext()` just updates the in-memory current context; it's sent with the next turn (and the Gateway decides whether to inject a delta). Debounce rapid changes.
- On an `escalated` frame, show a "connecting you with a teammate" state and emit the `escalated` event.
- Ship a `PageContextProvider` React helper that maps the host app's route/user to `PageContext` and calls `setPageContext` automatically.
- No Vapi SDK import, no Vapi token handling — the browser only talks to the Gateway.

## 5) `examples/onboarding-demo`

Minimal Vite React host: fakes a host session JWT, wires `PageContextProvider` across two routes (e.g. `/onboarding/representatives`, `/onboarding/contract`), mounts the chat widget, and proves the loop against the Gateway.

## Implementation notes

- pnpm workspaces; strict TypeScript. `packages/contract` has zero runtime deps and is the single shared source of `PageContext` for both Gateway and SDK.
- The `VAPI_PRIVATE_KEY` lives only in the Gateway env; it must never appear in `packages/agent-sdk` or the demo.
- Keep the crawl data mocked (`get_context` returns fixtures); real Rallio/onboarding data is a later phase.
- Make the assistant registry and `escalationRouter` multi-product from the start (Rallio/EverConnect will add entries), but ship only the onboarding entry and the Slack safety-valve now.
- Dockerize the Gateway; `docker compose up` runs it locally. Include deploy notes for a generic container host (Cyrus self-hosts for now).
- Leave clear, commented seams labeled `// LATER (voice)` and `// LATER (actions)` where those phases plug in — but implement neither.

## Output

A running monorepo where `examples/onboarding-demo` opens a **chat** with the onboarding agent through the self-hosted Gateway, the agent is page-aware (snapshot at start + live delta on route change), it fetches mock account data via the `get_context` server tool, and asking for a human posts to Slack via `escalate_to_human`. Verify: (1) the browser never receives or holds a Vapi key/token — it only talks to the Gateway; (2) changing the route in the demo changes what the agent knows on the next turn; (3) `escalate_to_human` posts to Slack with reason + PageContext and the widget shows the escalation state; (4) `packages/contract` is the only definition of `PageContext`, imported by both gateway and SDK; (5) no voice, browser tokens, or UI-action code exists — only commented seams.
