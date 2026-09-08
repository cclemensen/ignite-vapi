/**
 * Page copy the host sends to the agent for the V2 tab.
 * Authoritative client numbers live in knowledge/acme/*.md — call search_knowledge.
 */
export const V2_HARVEST_PAGE_CONTENT = `# V2 — Digital Twin Intelligence

This tab demonstrates a future-state Ignite Visibility agent: an Ignite Digital Twin (how senior strategists think) connected to a Client Digital Twin (everything known about this account). The conversation layer is the existing Vapi widget. Vapi is not the knowledge store.

Active client: **Acme Home Services** (fictional). Digital twin connected.

Equation: Ignite expertise + client context = connected intelligence.

## How to answer on this tab

For Acme strategy, performance, stakeholders, meetings, or recommendations: call \`search_knowledge\` with specific queries (August performance, Phoenix vs Dallas, last QBR, Robert Kim / CFO, Ignite paid media principles). Do not invent numbers.

Optimize toward booked appointments and blended CAC, not CPL alone. Separate media problems from operational problems.

## Acme snapshot (September 2026)

- 32 US locations · HVAC / plumbing / electrical · ~$185M revenue
- Ignite since March 2025 (18 months)
- Paid media ~$1.1M/month (Google Search $550k, LSA $250k, Microsoft $90k, Meta $150k, programmatic $60k)
- Goals: +15% booked appointments vs Q1 2026 monthly average (9,800 → 11,270); book rate 55% (now 51%); blended CAC $241 (now $268); 5 new markets in 12 months
- Mar–Aug 2026: March acceptable → April/May trough → late-May restructure → August best efficiency (CPL $50, CPBA $98, ROAS 4.05, booked 11,220)
- Phoenix vs Dallas: CPL $50 vs $51; book 59% vs 43%; answer rate 91% vs 68%; GBP 4.5★ vs 3.6★
- People: Dana Whitfield CEO; Marcus Ellison CMO (growth if outcomes move); Robert Kim CFO (CAC); Priya Shah VP Marketing; Elena Vasquez VP Ops (blames lead quality)
- Last QBR: 2026-08-20 — hold $1.1M; Phoenix increment only after SLA snapshot; no Dallas/Meta increase; finish offline conversion import by October; no website redesign

Corpus files: knowledge/acme/ignite-expertise.md, client-profile.md, performance.md, relationship-history.md, meeting-notes.md, strategic-context.md.

## Architecture (what this page shows)

Voice/chat → Vapi (conversation) → Agent/LLM → context orchestrator → Ignite twin + client twin → response.

Today: Markdown via search_knowledge. Later: graph + vector + CRM/ads/analytics/transcripts. Live Rallio lookup (query_rallio_account) already exists as a client-system adapter.
`;
