# AgentKit — A Reusable Voice/Chat Agent Layer on Vapi

**Design doc for the engineering team**
Owner: Cyrus Clemensen · Ignite Visibility / EverCommerce · Draft, August 2026
Platform: Vapi (voice + chat) · Adoption path: Onboarding → Rallio → EverConnect

---

## 1. Purpose & goals

We are standing up a voice/chat support agent for the client onboarding flow. Rather than build it once for onboarding, we are building it **once for the company** — a thin, reusable wrapper around Vapi that any SaaS surface can adopt. Onboarding is the pilot; the real destinations are the **Rallio platform** and then **EverConnect**.

Design goals:

- **Page-aware.** The agent always knows what product, page, and state the user is on, and reacts as the page changes.
- **Reusable.** A new product adopts the agent by implementing one contract and mounting one widget — not by rebuilding the integration.
- **Voice and chat from the same brain.** One assistant serves both channels.
- **Answer-first, safe.** v1 explains and guides; it does not write to real data. It escalates to a human when it should.
- **Self-hostable.** The backend runs standalone today (Cyrus hosts it) and can move into the platform backend later without a rewrite.

Non-goals for v1: taking actions/writes in the product (Phase 3), full multi-domain squads (introduced as Rallio/EverConnect deepen), outbound/phone campaigns.

---

## 2. Architecture at a glance

Three components and one shared contract:

1. **`@ignite/agent-sdk` (frontend).** Drop-in the host app mounts in ~10 lines. Ships the voice + chat widget, a `PageContextProvider` the app wires to its router/store, channel-agnostic session boot, and the context-injection plumbing.
2. **Agent Gateway (backend, self-hostable).** Mints scoped Vapi tokens, hosts the server-side tools, holds the per-product assistant/prompt registry, receives Vapi webhooks, and owns the human-escalation path. Keeps secrets and sensitive data off the browser.
3. **The canonical contract.** One shared `PageContext` + tool schema every product implements. This is the reuse core.

```
Browser (host SaaS app: Onboarding / Rallio / EverConnect)
  └─ @ignite/agent-sdk  (voice + chat widget, PageContextProvider)
        │  1) exchange host JWT → scoped Vapi public token
        │  4) escalate → human
        ▼
  Agent Gateway  (self-hosted service)
        │  registry: per-product assistant + prompt + tools
        │  server tools: authoritative/sensitive data (account, plan, step)
        │  webhooks: analytics, transcripts, escalation
        ▼
  Vapi  (permanent assistant + per-session overrides; runs voice/chat)
        ▲  2) session start: variableValues (context snapshot)
        │  3) mid-session: addMessage (live context deltas)
        │     server tool calls ──────────────► Agent Gateway
```

---

## 3. Context delivery — four channels, each a Vapi primitive

The wrapper's core job is standardizing how context reaches the agent. Vapi gives four mechanisms with different freshness/trust profiles; AgentKit exposes them behind one interface.

| Channel | When | Vapi primitive | v1 |
|---|---|---|---|
| **Snapshot** — who/where/what at start | Session boot | `assistantOverrides.variableValues` templated into the system prompt | ✅ |
| **Live deltas** — what just changed | On route/state change | `vapi.addMessage({ role: 'system', … })` pushed by the host app | ✅ |
| **Authoritative / sensitive fetch** — account, plan, billing | On demand | Server-side custom tool → Agent Gateway, authenticated | ✅ |
| **Act on the UI** — navigate, highlight, prefill | On demand | Client-side tools (no server URL) → `tool-calls` events | ⏳ v2 |

Key constraint that shaped this: **client-side tools are one-way** — they fire browser side-effects but cannot return data to the model. So "read the page and reason on it" is done via `addMessage` (context in) and server tools (data in), while "do something on the page" is the separate client-tool channel we defer to v2.

Sensitive data (PII, payment, billing status) is **never templated into the prompt**. It is reachable only through Gateway server tools, gated by the caller's verified identity.

---

## 4. The canonical `PageContext` contract

Because the destinations are full platforms (Rallio, EverConnect), the contract is designed platform-shaped from day one. The onboarding wizard is simply the shallowest instance of it.

```ts
interface PageContext {
  product: 'onboarding' | 'rallio' | 'everconnect' | string;
  module?: string;        // e.g. 'leads', 'campaigns', 'reputation', 'billing'
  page: { route: string; title?: string };
  entity?: { type: string; id: string; label?: string };  // the thing on screen
  flow?: { name: string; step: string; totalSteps?: number }; // wizards/onboarding
  user: { id: string; role?: string; locale?: string };   // from host session
  state?: Record<string, unknown>;   // small, whitelisted, non-sensitive UI state
  pageContent?: string;  // host-supplied copy of what the user sees (from route/CMS/store)
  capabilities?: string[];           // allowed actions (reserved for v2)
}
```

Rules: `state` is a small, explicitly-whitelisted bag of non-sensitive UI facts (current tab, unsaved-changes flag, selected filter) — not a dump of app state, and never secrets. **`pageContent`** is how the host tells the agent what's on screen — prose from your app or CMS, up to ~16k chars; this replaces maintaining a parallel markdown corpus per page. Anything authoritative or sensitive is fetched via a server tool keyed on `user.id`, not passed in context.

---

## 5. Assistant strategy

- **Permanent base assistant per product**, versioned and dashboard-managed, referenced by ID. Per-session behavior comes from `assistantOverrides` (`variableValues`, `toolIds`). We avoid fully transient assistants so sensitive config stays server-side (Vapi's own guidance).
- **One shared system-prompt template** with slots (`{{product}}`, `{{module}}`, `{{page}}`, `{{flow.step}}`, `{{user.role}}`) and a single branch on `{{transport.conversationType}}` so the same prompt serves voice (spell numbers, one question at a time) and chat (markdown, richer formatting).
- **Knowledge base** for help content (onboarding FAQs, call-handling cheat sheets, product docs) via Vapi's query tool, or a Gateway retrieval tool if we want the content to live with us.
- **Graduate to Squads** as Rallio/EverConnect deepen: domain-specialist assistants (leads, billing, reputation) with handoff. The SDK hides this — the host app never changes; the Gateway decides which assistant/squad answers based on `PageContext.module`.

---

## 6. Human escalation (first-class)

Some support chats must reach a real person. Escalation is a core capability, not a fallback bolt-on.

- **Trigger paths:** the user asks for a human; the agent hits low confidence or an out-of-scope/sensitive topic; or a rule fires (e.g. billing dispute, angry sentiment).
- **Tool:** an `escalate_to_human` server tool on the Gateway. The Gateway decides the route by product/context.
- **Chat routes:** hand off to a live agent queue, post to the relevant Slack channel (reuse the brand-channel routing already built for the onboarding automations), or open a ticket — with the transcript + `PageContext` attached so the human has full history.
- **Voice routes:** warm transfer via Vapi `transferCall` to a number or a human queue, with a spoken hand-off message and context summary.
- Every escalation is logged (who, why, where routed) for SLA tracking.

---

## 7. Identity & security

- **Identity reuse.** The SDK forwards the host app's existing session/JWT to the Gateway. The Gateway verifies it, derives `user.id` / `account.id` / `role`, and uses that as the trust boundary for all server tools. The agent never takes the user's word for who they are.
- **Browser token.** The Gateway mints a short-lived (≤1h) **public-scoped Vapi JWT** restricted by `allowedOrigins` + `allowedAssistantIds` (`allowTransientAssistant: false`). The private Vapi key never leaves the Gateway.
- **Server tools** authenticate with a shared secret and identify the session via Vapi's signed variables (`call.id`, etc.), not LLM-passed arguments.
- **Compliance: standard.** No PCI/HIPAA/ZDR mandate today, but: sensitive data stays behind server tools with authorization checks; voice sessions carry recording consent; we keep the option to flip on Vapi zero-data-retention per assistant if a surface ever needs it.

---

## 8. Hosting

The Gateway is a **standalone, self-hostable service** (containerized, config via environment) so Cyrus can run it now — on any host (Render / Fly / Vercel functions / a container) — before we decide its permanent home. It has no hard dependency on Rallio's infrastructure. Because Rallio and EverConnect are already unified (shared nav, `app1.`/`app2.`), the Gateway is designed to later fold into the platform backend and own a **single continuous session as the user moves across app1 ↔ app2** — the conversation shouldn't reset at the boundary.

Environments: `dev` / `uat` / `prod`, each with its own Vapi keys, assistant IDs, and allowed origins.

---

## 9. How a new product adopts AgentKit

1. Implement the `PageContextProvider` — map the app's router/store to the canonical `PageContext`.
2. Register an assistant config + prompt (and any domain squad members) in the Gateway registry.
3. Mount the widget and pass the host session token.

That's the whole adoption cost — the reason product #2 (Rallio) and #3 (EverConnect) are integration work, not rebuilds.

---

## 10. Phased roadmap

- **Phase 0 — foundations.** Self-hostable Gateway (token minting, registry, one server tool, webhook receiver, `escalate_to_human`), SDK skeleton (voice + chat boot, context injection), `PageContext` v0 contract. Onboarding is the first host.
- **Phase 1 — onboarding pilot.** Voice + chat live on the onboarding flow; snapshot + live deltas; help KB; escalation to Slack/live/ticket; analytics via webhooks. Answer-only.
- **Phase 2 — Rallio + hardening.** Adopt on the Rallio platform (multi-module context), introduce per-domain squad members where needed, observability (Vapi boards/evals), prompt versioning, escalation SLA.
- **Phase 3 — EverConnect + actions.** Adopt on EverConnect with continuous cross-app sessions; turn on the client-side action channel (allowlist + user confirmation) and selective server write-tools.

---

## 11. Open items

- Permanent home for the Gateway (self-hosted now; platform backend later).
- Live-agent queue product for chat handoff (Slack-only to start, or a dedicated tool?).
- Knowledge-base source of truth (Vapi KB vs Gateway retrieval over our own Help Center content).
- Analytics/eval targets and the escalation SLA definition.

---

## 12. Harvest agent strategy — near-term & long-term

Full detail: [HARVEST-AGENT-STRATEGY.md](./HARVEST-AGENT-STRATEGY.md)

The through-line is a single **`PlatformAdapter`** interface in the Gateway: near-term, the Gateway calls an adapter live on each tool invocation; long-term, a harvesting orchestrator calls the *same* adapters on a schedule and materializes their output. Near-term ships a read-only, live **Rallio** connector (`query_rallio_account`) using an account key onboarding already shares with Rallio — no new identity work. Long-term adds a **`client_id_map`** identity-resolution layer for platforms that do not share a key (Salesforce, Stripe, EverConnect, 33 Mile Radius), a **Unified Client Record** with per-field provenance (source + last refreshed), and a **synthesis layer** that summarizes health/risk signals rather than dumping raw fields into the prompt. **`get_context`** eventually reads from that synthesized record instead of page context alone; live per-platform tools remain for fresher reads. **Call transcripts** are the next harvested source once voice/full chat lands. The Rallio adapter built now is the first registered plugin, not a prototype to discard.
