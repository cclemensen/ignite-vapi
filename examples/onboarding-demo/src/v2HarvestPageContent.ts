/**
 * Page copy the host sends to the agent for the V2 Harvest tab.
 * In production this comes from your route/CMS/store — not a separate AgentKit KB.
 */
export const V2_HARVEST_PAGE_CONTENT = `# V2 — Full client context

How the support assistant gets client context beyond the current page — Rallio, CRM, billing, and eventually every Ignite system. Two layers: the conversational agent (voice/chat) and the harvest layer (background data plumbing it reads from).

## At a glance

It is NOT a separate bot running 24/7 tailing each customer in real time. It is a data layer: near-term, live lookups when the assistant needs them; long-term, a scheduled job that refreshes a unified client record the same assistant reads.

## Two systems, one interface

**Real-time · conversation — What you speak to**
Vapi assistant + AgentKit Gateway. Triggered per question/call. Identity from host JWT (accountId, role). Never trusts what the user claims about who they are.

**Background · harvest — What fills the record**
A harvesting orchestrator (cron or queue worker) calls the same PlatformAdapter plugins on a schedule and writes a Unified Client Record — refreshed periodically, not streamed in real time. Keyed by unifying_client_id. Per-field provenance (source + fetchedAt). Synthesis step → health/risk summary for the agent.

## Near-term — live Rallio (built)

query_rallio_account is read-only: answer questions about Rallio setup, never write. Rallio already shares an account key with onboarding.

Flow: User asks → Vapi → Gateway tool POST /v1/tools/query_rallio_account → accountId from verified host JWT → Rallio adapter (GET Rallio API, ~5 min cache) → JSON fields returned to the model.

No durable customer log yet — stateless across sessions. Each tool call means "what does Rallio say right now?"

## Long-term — unified client record (planned)

Salesforce, Stripe, EverConnect, and 33 Mile Radius do not share one key like Rallio.

Flow: client_id_map (unifying_client_id → rallio_id, salesforce_id, stripe_id, …) → Harvest orchestrator (scheduled, calls every adapter) → Unified Client Record (DB/warehouse, value + source + fetchedAt per field) → Synthesis layer (health signals, outstanding items) → get_context graduates to read synthesized record; live tools remain for fresher reads.

Call transcripts join as the next harvested source once voice/chat history is stored.

## Myth vs reality

- Self-running agent per client? Partially. Background worker refreshes records; chat/voice agent stays reactive.
- Real-time log of everything? No. Periodic materialization + provenance; live tools when freshness matters.
- One client ID everywhere? Long-term: unifying_client_id + client_id_map per platform.
- Cross-session memory? Long-term: unified record + synthesis — not a separate memory store.
- Is near-term Rallio throwaway? No. Same PlatformAdapter interface the orchestrator reuses later.

## Build sequence

1. Now — PlatformAdapter + Rallio + query_rallio_account (live, read-only)
2. Next platform — repeat adapter pattern (likely Salesforce)
3. 2+ platforms without shared key — client_id_map identity resolution
4. Several adapters — orchestrator + Unified Client Record + provenance
5. Record has history — synthesis layer; get_context reads from it
6. Voice landed — call transcripts as another adapter

## PlatformAdapter

interface PlatformAdapter {
  platform: string;
  fetchClientData(clientRef: string): Promise<{ fields; fetchedAt; source }>;
}

Near-term: Gateway invokes on each tool call. Long-term: orchestrator invokes the same adapters on a schedule and persists output.
`;
