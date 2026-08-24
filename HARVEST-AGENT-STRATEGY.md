# Harvest Agent Strategy — Near-term & Long-term

How AgentKit gets client context beyond the current page: a near-term plan (Rallio, live) and a long-term plan (unified client record across systems), connected by one architectural choice so the near-term work isn't thrown away later.

## The one idea that ties both phases together

Build a single **`PlatformAdapter`** interface in the Gateway now, even though only one adapter (Rallio) exists at first:

```
interface PlatformAdapter {
  platform: string;                 // 'rallio', later 'salesforce', 'stripe', ...
  fetchClientData(clientRef: string): Promise<{
    fields: Record<string, unknown>;
    fetchedAt: string;              // ISO timestamp — provenance starts here
    source: string;                 // adapter's platform name
  }>;
}
```

Near-term, the Gateway calls this adapter live, per tool call, no storage. Long-term, a harvesting orchestrator calls the *same* adapters on a schedule and writes their output into a unified store. The Rallio adapter built today becomes the first plugin in that registry — nothing about it gets rebuilt, only reused. This is the through-line: **near-term work is long-term infrastructure, not a prototype to discard.**

## Near-term: Rallio, read-only, live

**Scope:** a new server tool, `query_rallio_account`, that looks up a client's Rallio account/profile data on demand. Read-only — it can answer questions, it cannot change anything in Rallio. This matches the crawl-phase "answer, don't act" scope already set for the rest of AgentKit.

**Identity:** a shared key already links onboarding accounts to Rallio accounts, so no new mapping step is needed for this platform. The Gateway resolves that existing key from the session's identity and passes it to the adapter as `clientRef`. (This is notably easier than the long-term problem below — Rallio is the exception, not the template, for identity.)

**Access:** the Gateway calls Rallio's API directly with a service credential (`RALLIO_API_KEY`, `RALLIO_API_BASE_URL`), the same pattern already used for the Vapi private key — never exposed to the browser.

**Freshness:** live reads, not cached in a store. A short in-memory TTL cache (a few minutes, per `clientRef`) is enough to avoid redundant calls within one chat session — no materialized record needed yet for a single platform.

**Memory:** deliberately out of scope here. The near-term tool is stateless across sessions — it answers "what does Rallio say right now," not "what have we talked about before." Cross-session memory is a long-term feature (see below), not something to bolt onto a single-platform connector.

## Long-term: unified client record across systems

**The real identity problem.** Rallio has a shared key today; Salesforce, Stripe, EverConnect, and the 33 Mile Radius admin tools do not have one common key between them. Long-term needs a **Client Identity Resolution** layer: a mapping table —

```
client_id_map(unifying_client_id, platform, platform_client_id)
```

— seeded wherever a shared key already exists (Rallio) and built out (matching rules, manual confirmation, or a captured field during onboarding) for the platforms that don't yet have one.

**Harvesting orchestrator.** For each `unifying_client_id`, a scheduled or event-driven job calls every registered `PlatformAdapter` (Rallio, then Salesforce, Stripe, EverConnect, 33 Mile Radius, and — the next concrete source — **call transcripts**) and writes the results into a **Unified Client Record**, materialized rather than real-time. Client data changes infrequently (especially for franchises), so a cached, periodically-refreshed record is the right shape, not a live fan-out to five systems on every chat turn.

**Provenance per field.** Every field in the unified record keeps where it came from and when it was last refreshed, rather than silently overwriting when two systems disagree. Messy, conflicting source data is normal here — provenance lets the agent (or a human) know which value to trust.

**Synthesis layer.** An agent step summarizes and reasons over the unified record — client summary cards, health/risk signals, "what's outstanding" — rather than handing the raw record straight to the support agent. This is also where cross-session memory naturally lands: once there's a durable record with a history, "the agent remembers past conversations" is really "the agent reads the synthesized record," not a separate memory system to design.

**`get_context` graduates.** Today it passes through page context. Near-term adds a second, separate tool (`query_rallio_account`) rather than overloading `get_context`. Long-term, once the unified record exists, `get_context` (or a renamed successor) reads from the synthesized record directly, and the live per-platform tools remain available for anything that needs to be fresher than the record's refresh cycle.

## What this means as a build sequence

1. **Now:** `PlatformAdapter` interface + Rallio adapter + `query_rallio_account` tool, live reads, read-only, using the existing shared key. (See `CURSOR-PROMPT-rallio-connector.md`.)
2. **Next platform:** repeat the same adapter pattern for whichever system has the next-clearest identity story (likely Salesforce, given CRM data is usually the anchor).
3. **When 2+ platforms exist without a shared key:** stand up the `client_id_map` identity resolution table — this is the real long-term unlock, and it isn't needed until Rallio stops being the only source.
4. **Once several adapters exist:** build the harvesting orchestrator + Unified Client Record store + provenance model.
5. **Once the record has real history:** add the synthesis layer, then graduate `get_context`.
6. **Later still:** call transcripts join as an adapter once voice/full chat lands.

Each step only becomes necessary when the previous one's limits are actually hit — nothing here is built ahead of need.
