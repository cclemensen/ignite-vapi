Restructure the AgentKit demo (`examples/onboarding-demo`) into three tabs — **Overview**, **Embed**, **Example page** — with the chat agent present and context-aware on all three. Edit only `examples/onboarding-demo`; do not touch the SDK, Gateway, contract, or knowledge corpus.

## Context

Today the demo has two tabs (Walkthrough, Embed & use). We're reframing it so the demo tells the story:

- **Tab 1 — Overview (default):** a README-style page: what AgentKit is, why we built it, and how data feeds the agent. Not code-heavy — readable prose + cards.
- **Tab 2 — Embed:** the existing "Embed & use" how-to (install, mount, keep page-aware, go-live) with its copyable `CodeBlock` snippets.
- **Tab 3 — Example page:** the current onboarding walkthrough (step nav + sample data + the `PageContext`/events panels) — the sandbox where you actually test/demo the agent.

The chat widget (`AgentWidget`) stays mounted across all three tabs, and the `PageContext` handed to `PageContextProvider` reflects the active tab, so the agent always knows which page the user is on (switching tabs pushes a live context delta).

## Key constraint — keep `product: 'onboarding'`

The Gateway routes by `product` to the registered assistant. All three tabs must keep `product: 'onboarding'` so the assistant resolves. Differentiate tabs with `module` and `page` (and, on the Example tab only, `flow`). Do **not** invent a new product value.

## Tab wiring

Replace the current 2-tab header with a 3-tab nav: **Overview · Embed · Example page**, defaulting to Overview. Keep `<AgentWidget />` rendered **outside** the tab switch so it persists on every tab. Drive the active tab in state (keep the hash-route approach if it's already there: `#overview`, `#embed`, `#example`).

Derive the `PageContext` from the active tab and pass it to `PageContextProvider`:

- **Overview:** `{ product: 'onboarding', module: 'overview', page: { route: '/overview', title: 'Overview — About AgentKit' }, user }`
- **Embed:** `{ product: 'onboarding', module: 'embed', page: { route: '/embed', title: 'Embed & use' }, user }`
- **Example page:** the existing `toPageContext(page, user)` for the selected onboarding step, with `module: 'example'` added. This is the only tab that sets `flow` (name/step/totalSteps).

Because the provider already re-pushes context when its `context` prop changes, switching tabs will deliver a live delta automatically — so asking the agent "what page am I on?" answers correctly on each tab.

## Tab 1 — Overview content

Render as readable sections/cards (light theme, same card styling as the rest of the demo). Use this copy (edit lightly for fit, keep it substantive — no lorem):

**AgentKit — page-aware support, built once for every product**
A reusable layer on top of Vapi that drops a page-aware voice/chat support agent into any of our SaaS surfaces. Onboarding is the pilot; Rallio and then EverConnect are next. Each product adopts it in ~10 lines by implementing one shared contract — not a rebuild.

**Why we built it**
- Clients stall in onboarding when they can't find things (Google Ads Customer ID, GA4 access, etc.). The agent answers "what/why/where" instantly, in context, and hands off to a human when needed.
- Built once, reused everywhere: one contract, one Gateway, one knowledge base — consistent support across products instead of a bespoke bot per app.

**How it's built (three pieces)**
- `@ignite/agent-sdk` — the drop-in front-end widget (this demo uses it).
- **Agent Gateway** — a self-hostable service that holds the Vapi key, runs the tools, and talks to Vapi. The browser only ever talks to the Gateway.
- `@ignite/agent-contract` — the shared `PageContext` + tool schema every product implements.

**How data feeds the agent** (the important part)
- **Page context — snapshot:** at the start of a chat, the host app's current `PageContext` (product, page, step, role, whitelisted state) is templated into the assistant.
- **Page context — live delta:** when the user navigates, the SDK pushes an updated context message mid-conversation (that's what makes tab-switching here change the agent's answers).
- **`search_knowledge` tool:** the agent searches a curated markdown knowledge base (what/why/where for every onboarding data element, with reference links) — ~37 entries across Paid Media, Socius, and Earned Media.
- **`get_context` tool:** returns the real current page context (step, role, plan when the host provides it). Authoritative cross-system data (billing, account status) arrives later via the harvesting/identity layer.
- **`escalate_to_human` tool:** hands the conversation to a person (Slack today) with the transcript and page context attached.

**Where it is today (crawl phase)**
- Chat only (voice is a later phase, same assistant).
- Gateway-proxied, so no Vapi key ever reaches the browser.
- Runs in a keyless mock mode for local dev, or live against a real Vapi assistant.

**Try it:** open the chat (bottom-right, available on every tab). Ask *"How do I find my Google Ads Customer ID?"* anywhere, or go to the **Example page** tab, switch steps, and ask *"What step am I on?"* to watch page-awareness in action.

Add a small "how the pieces connect" visual if easy (Browser → SDK → Gateway → Vapi, with the knowledge base and tools hanging off the Gateway) — a simple boxes-and-arrows block, not a dependency.

## Tab 2 — Embed

Keep the existing "Embed & use" content and `CodeBlock` snippets exactly as they are (install, React/Vanilla mount, keep-it-page-aware, Gateway/go-live). Just move it under the "Embed" tab. No snippet changes.

## Tab 3 — Example page

Move the current walkthrough here unchanged: the left "Setup" step nav, the sample onboarding page content, and the `PageContext`-sent + SDK-events panels. This remains the interactive sandbox. Ensure the step nav still updates `flow.step` and that switching steps pushes context (as it does today).

## Implementation notes

- Only `examples/onboarding-demo` changes. Reuse the existing `CodeBlock`, `toPageContext`, `PAGES`, `getHostSession`, and `AgentWidget` — don't rewrite them.
- Light theme unchanged. Keep the header brand; replace the tab toggle with the 3-tab nav.
- `<AgentWidget />` and `<PageContextProvider>` wrap all tabs so the agent persists and stays context-aware; only the `context` value changes per tab.
- Keep `product: 'onboarding'` on every tab.

## Output

The demo at `:5173` opens on **Overview** (the README), with **Embed** and **Example page** tabs beside it. The chat launcher is present on all three. Asking "what page am I on?" answers "Overview," "Embed," or the onboarding step depending on the active tab; switching tabs mid-chat updates the agent on the next turn. The Example page remains the interactive test sandbox.
