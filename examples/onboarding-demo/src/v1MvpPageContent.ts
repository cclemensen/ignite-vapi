/** Page copy the host sends to the agent for the V1 MVP tab. */
export const V1_MVP_PAGE_CONTENT = `# V1 — MVP scope

What ships in the first release: a page-aware voice and chat agent on the onboarding pilot, built once so other Ignite platforms can adopt the same SDK + Gateway pattern.

## In scope (MVP)

**Experience**
- Chat widget + voice (mic) on the same Vapi assistant
- Page-aware answers from PageContext and pageContent (what the user sees on screen)
- Live context deltas when the user navigates within the host app
- Human escalation with transcript + PageContext (demo uses mock team inbox)

**Platform pieces**
- @ignite/agent-sdk — drop-in widget + PageContextProvider
- Agent Gateway — self-hostable; Vapi keys and tools stay server-side
- @ignite/agent-contract — shared PageContext and tool schemas

**Server tools (MVP)**
- get_context — page metadata, pageContent, whitelisted state (identity from host JWT)
- search_knowledge — shared onboarding how-tos (Google Ads CID, GA4 access, etc.)
- escalate_to_human — log + hand-off message to the user

**Auth & deploy**
- Host session JWT (HS256 secret for demo; RS256 public key path for real hosts)
- Docker / Render all-in-one: demo UI + Gateway on one URL
- Vapi assistant with voice, transcriber, and server-tool callbacks to Gateway

**Pilot**
- Onboarding product in registry; Example page walkthrough in this demo

## Out of scope (V2 and later)

- Unified client record across Salesforce, Stripe, EverConnect, Rallio, etc.
- Harvest orchestrator, client_id_map, synthesis layer, cross-session “memory”
- Live platform adapters beyond page context (e.g. query_rallio_account → V2)
- Production live-agent queue (Slack, ticketing) — MVP logs + mock inbox only
- Client-side UI actions / writes to real data
- Redis-backed sessions for multi-instance scale-out

See the V2 — Full client context tab for the harvest architecture and cross-system data plan.
`;
