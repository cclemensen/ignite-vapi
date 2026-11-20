# AgentKit system architecture

How knowledge becomes markdown, how the Rallio demo talks to Vapi, and where Intercom and Render fit.
This reflects the MVP in this repo, which demonstrates end-to-end knowledge ingestion, Rallio
customer context, Vapi orchestration, and Intercom escalation.

**At a glance:** 3 automated help syncs · 4 Vapi Squad members · 2 Intercom token roles · 1 Render Gateway host

> **Document posture.** Sections 1–5 describe the implemented MVP. Sections 6–10 capture production
> considerations and open decisions for Ignite engineering alignment. This document does not claim
> the MVP is production-ready, and it does not prescribe Ignite's final stack.

> **Trust boundary.** Identity and account scope come from the host JWT verified by the Gateway.
> Brand filters knowledge only — it is not authorization. The production Articles token never opens
> chat conversations.

---

## 1. Knowledge ingest → markdown corpus

Public help centers sync into versioned markdown files. Manual CS corpora are authored from source
docs. The Gateway indexes the corpus at boot with draft / proposed / demo gates. A new data source
plugs into the same sync → markdown → GitHub Actions path.

```mermaid
flowchart LR
  fsr["FSR help site<br/>sitemap scrape"] -->|HTML → MD| sync
  bpr["BPR help site<br/>sitemap scrape"] --> sync
  rallioHc["Rallio Help Center<br/>Articles API"] -->|ARTICLES_TOKEN| sync
  newSrc["New data source<br/>next pipeline"] -->|add script| sync
  manual["Manual docs<br/>Help Desk / Socius …"] -->|hand-authored| md
  sync["Sync scripts<br/>pnpm sync:*"] -->|diff via manifest| md
  md[("knowledge/*.md<br/>+ _corpus.json")] -->|PR if changed| gha
  gha["GitHub Actions<br/>MVP scheduler"] -->|merge → Render| boot
  boot["Gateway boot<br/>index + gates"]
```

| Corpus | How it gets in | Brands | Production gate |
| --- | --- | --- | --- |
| `five-star-rated/` | `sync:fsr-help` (sitemap) | five-star-rated | approved · current |
| `best-pick-reports/` | `sync:bpr-help` (sitemap) | best-pick-reports | approved · current |
| `rallio-help/` | `sync:rallio-help` (Articles API) | all | approved · current |
| `onboarding/` | manual | all | approved (+ draft Meta/MS) |
| `ignite-help-desk/`, `socius/`, `legacy-*/` | manual from source docs | brand-specific | draft (excluded in prod) |
| `rallio-intake/` | manual proposed portal | all | proposed (excluded) |
| `knowledge/<new>/` | new data source → new sync script | per `SCHEMA.md` | set in `_corpus.json` |

### 1a. Adding a new data source pipeline

Same shape as the FSR / BPR / Rallio help syncs: one new source → one sync script → one corpus
folder → register it in `package.json` and the Actions workflow.

```mermaid
flowchart LR
  new["New data source<br/>site / API / export"] --> script["sync-#lt;name#gt;.mjs<br/>reuse help-sync lib"]
  script --> folder[("knowledge/#lt;name#gt;/<br/>_corpus.json")]
  folder --> pkg["package.json<br/>sync:#lt;name#gt;"]
  pkg --> workflow["sync-knowledge.yml<br/>add job step"]
  workflow --> deploy["Merge + deploy<br/>Gateway re-index"]
```

1. Create `knowledge/<name>/_corpus.json` (brands, domain, gates).
2. Add `scripts/sync-<name>.mjs` (reuse `scripts/lib/help-sync.mjs` or the API pattern).
3. Add `pnpm sync:<name>` and include it in `sync:knowledge`.
4. Add a step in `.github/workflows/sync-knowledge.yml`.
5. Commit the generated markdown; Render reloads the knowledge base on deploy.

### 1b. Scheduled updates and diffs (MVP)

This standalone MVP uses GitHub Actions only — not AWS Lambda or other Ignite job runners. Cadence
can change later without changing the sync scripts.

`sync-knowledge.yml` runs monthly (1st of the month, 12:00 UTC) plus on-demand via
`workflow_dispatch`. Diffs use a per-corpus `.sync-manifest.json` (lastmod + content SHA); removed
articles move to `_archived/`. The workflow opens a PR only when files change.

```mermaid
flowchart LR
  cron["Cron schedule<br/>monthly (MVP)"] --> actions
  dispatch["workflow_dispatch<br/>run on demand"] --> actions
  actions["GitHub Actions<br/>standalone MVP"] --> run["pnpm sync:*<br/>manifest diffs"]
  run -->|added / updated / archived| pr["Open PR<br/>only if MD changed"]
  pr -->|after merge| render["Render deploy<br/>boot loads KB"]
```

| Mechanism | What it does | MVP choice |
| --- | --- | --- |
| GitHub Actions cron | Timed sync of all registered pipelines | Used now (monthly) |
| `workflow_dispatch` | Manual re-sync from the Actions UI | Used now |
| `.sync-manifest.json` | Skip unchanged; update/archive diffs only | Used now |
| PR → merge → Render | Human review, then the Gateway re-indexes at boot | Used now |
| Lambda / other schedulers | Possible later if Ignite standardizes there | Not assumed for MVP |

---

## 2. Live conversation path

The demo (or a future Rallio host) obtains a session JWT, the Gateway attaches customer context, and
the Vapi Squad answers and calls tools back into the Gateway.

```mermaid
flowchart LR
  demo["Rallio demo<br/>SDK widget"] --> jwt["Host JWT<br/>/api/session"]
  jwt -->|Bearer| gw["Agent Gateway<br/>chat / voice"]
  gw --> ctx["variableValues<br/>brand · account · session"]
  ctx -->|squadId| squad["Vapi Squad<br/>4 specialists"]
  squad -->|tool calls| tools["Gateway tools<br/>search · handoff …"]
  tools -->|search_knowledge| kb[("KB index<br/>in-memory")]
  tools -->|escalate / handoff| intercom["Intercom TEST<br/>human handoff"]
  intercom -.->|teammate replies| demo
```

**Every chat / voice turn**

1. Verify the host JWT (user, `account_id`, brands).
2. Merge `PageContext` + simulated profile overlays.
3. Build `variableValues` (customerBrand, accountId, sessionId).
4. Call Vapi with `squadId` + overrides.
5. Tools resolve the same AgentKit session.

**Gateway server tools** (`/v1/tools/*`)

| Tool | Purpose |
| --- | --- |
| `search_knowledge` | Brand-filtered knowledge search |
| `get_context` | Page / identity snapshot |
| `query_rallio_account` | Account lookup, scoped to the session's account only |
| `escalate_to_human` (alias `handoff_to_human`) | Intercom TEST relay (or mock inbox locally) |
| `get_client_performance` | Fixture data today; CRM later |

---

## 3. Vapi Squad structure

Four specialists in the dashboard Squad. Phase 6 target: the Router classifies; human / outage /
ticket requests go straight to Service Requests; Intercom handoff lives only there.

```mermaid
flowchart LR
  router["Router<br/>classify + transfer"] --> onb["Onboarding<br/>domain=onboarding"]
  router --> know["Knowledge<br/>customer KB"]
  router -->|human / outage / ticket| sr["Service Requests<br/>tickets + human"]
  know -->|needs staff| sr
  onb --> sr
  know <--> onb
  sr --> know
  sr --> onb
```

| Specialist | Primary job | Key tools (target) |
| --- | --- | --- |
| Router | Intent → transfer | Squad transfers only |
| Onboarding | Access / data-element how-tos | `search_knowledge` (onboarding), `get_context` |
| Knowledge & Support | Brand + platform how-tos | `search_knowledge` (customer), `get_context` |
| Service Requests | Tickets, urgency, human | `search_knowledge` (+ operational), `handoff_to_human`, SF/Jira (dashboard) |

> **Implemented vs configured.** Gateway tools and knowledge gates are in this repo. Specialist
> prompts, the handoff matrix, and SF/Jira attachments are configured in the Vapi dashboard (staging
> clone first per Phase 6). The Developer panel for simulated login is already in the demo.

---

## 4. Connections and secrets

| Token | Environment | Used by | Notes |
| --- | --- | --- | --- |
| `INTERCOM_ACCESS_TOKEN` | Rallio **[TEST]** workspace | Gateway escalation + webhook relay only | The demo can use the mock inbox locally |
| `INTERCOM_ARTICLES_TOKEN` | **Production** Articles read | `pnpm sync:rallio-help` / CI only | Never loaded by the Gateway runtime |

### Other integrations

| System | Connection | Notes |
| --- | --- | --- |
| Vapi | Private key + Squad ID | Chat/voice; tools call back to the Gateway |
| Render | Docker Blueprint | Serves demo UI + Gateway; knowledge baked into the image |
| Rallio API | Optional `RALLIO_API_*` | Account lookup scoped to the session `account_id` |
| Salesforce / Jira | Vapi dashboard tools | Not implemented in this Gateway repo |
| Host apps | RS256 / HS256 JWT | Production IdP mints identity; the Gateway's demo-only `/api/session` mints simulated JWTs |

---

## 5. Local vs hosted

| Local | Hosted (Render) |
| --- | --- |
| Node 20+ · pnpm 9 | One URL: demo + `/v1` API |
| Gateway `:8787` · demo `:5173` | Knowledge gates closed in production |
| `VAPI_MOCK` optional | Auto-deploy from GitHub |
| Developer panel simulates logged-in profiles | In-memory sessions (single instance) |

---

## 6. MVP decisions & production considerations

Deliberate MVP scoping. Status values: **Implemented** (in this repo today), **MVP Limitation**
(acceptable for the demo, not for multi-tenant production), **Production Consideration** (requires
Ignite alignment before go-live).

| Area | Status | Current / intended approach |
| --- | --- | --- |
| Hosting | Implemented · Production Consideration | Render Blueprint hosts demo + Gateway for the MVP. Production hosting should follow Ignite infrastructure standards (platform TBD with engineering). |
| Session management | MVP Limitation · Production Consideration | In-memory map with TTL on a single Render instance. Production needs a shared session store so multi-instance and failover preserve conversation continuity. |
| Authentication | Implemented · Production Consideration | Gateway verifies a host-issued JWT (RS256 or HS256; optional issuer/audience). The demo-only `/api/session` mints simulated JWTs. Production should integrate Rallio's established identity and account authorization model. |
| Vapi callbacks | Implemented (partial) · Production Consideration | Tool/webhook shared-secret auth and session binding via AgentKit sessionId and chat/call indexes exist today. Production still needs stronger tenant isolation guarantees and replay protection. |
| Agent orchestration | Implemented · Production Consideration | Vapi Squad (4 specialists) for the MVP. Long-term: evaluate orchestration ownership and provider portability with Ignite engineering. |
| Agent configuration | MVP Limitation · Production Consideration | Specialist prompts and the handoff matrix live in the Vapi dashboard. Production should support versioning, staging tests, promotion, and rollback of agent configs. |
| Knowledge management | Implemented · Production Consideration | Markdown corpus + GitHub Actions sync/PR flow + boot-time gates. Production should address freshness SLAs, retrieval quality, source attribution, and prompt-injection defenses for retrieved content. |
| Intercom | Implemented (TEST) · Production Consideration | Rallio [TEST] workspace relay with webhook round-trip. Production requires defined two-way messaging, conversation ownership, agent availability, and an escalation state machine. |
| Observability | MVP Limitation · Production Consideration | Structured request logs today. Production should add centralized logging, correlation IDs across host → Gateway → Vapi → Intercom, latency/error dashboards, agent-behavior signals, and cost monitoring. |
| Integration resilience | MVP Limitation · Production Consideration | Basic failure logging on escalation/API paths. Production needs explicit timeouts, retries, idempotency keys, rate limiting, and graceful degradation when vendors are unavailable. |
| Data privacy | MVP Limitation · Production Consideration | Demo/test credentials are isolated from the Articles read token. Production must define customer-data handling, vendor retention, PII redaction in logs/transcripts, and audit requirements. |
| Testing | MVP Limitation · Production Consideration | Gateway unit/integration tests, a retrieval-quality baseline, and golden questions exist for knowledge. Production needs automated evaluation of agent accuracy, routing, tool authorization, and handoff behavior. |

---

## 7. Security & trust boundaries

Controls that exist in the MVP versus controls that production must add or harden. The Gateway
remains the enforcement point; the model is never trusted for identity or authorization.

| Control | Today (MVP) | Production requirement |
| --- | --- | --- |
| Rallio as identity authority | The Gateway's demo-only `/api/session` mints host JWTs; the Gateway verifies signature, expiry, and algorithms | Rallio (or Ignite IdP) issues identity; account permissions come from Rallio's authZ model, not the agent |
| JWT validation | Signature, expiry, approved algorithms (RS256/HS256); optional issuer/audience when configured | Require issuer, audience, and a signing-algorithm policy aligned with Rallio; reject weak/legacy algorithms |
| Session ↔ Vapi binding | Server-side session keyed by verified identity; tools resolve sessionId / chatId / callId indexes | Hard binding so a Vapi conversation cannot be resumed or tool-called under another tenant's session |
| Vapi tool callback auth | Shared secret (`x-vapi-secret` / `x-relay-secret`) with constant-time compare; separate webhook secret | Per-environment secrets, rotation, and replay protection (nonce/timestamp or equivalent) |
| Account-level authorization | `query_rallio_account` / performance tools use `session.identity.accountId` — never model-supplied account ids | Full account entitlement checks against Rallio permissions for every sensitive tool |
| Knowledge as untrusted content | Brand / domain / knowledge_type gates; retrieval returns text + provenance fields | Treat retrieved text as data, not instructions; add injection defenses and a citation policy |
| Read-only vs action tools | Current Gateway tools are read / search / context or escalate; no customer-data writes in the Gateway | Keep strict separation; action tools require explicit authZ, audit, and human confirmation where needed |
| Secret isolation | `INTERCOM_ARTICLES_TOKEN` (prod read) is never loaded by the Gateway; the TEST token is for the chat relay only | Separate demo / staging / production secret stores; no cross-environment credential reuse |

> **Not production-complete.** Shared-secret callback auth and in-memory sessions are appropriate for
> a single-instance MVP. Multi-tenant production needs stronger callback replay protection, shared
> session infrastructure, and Rallio-backed entitlement checks beyond JWT claims alone.

---

## 8. Production operational model

Intended operating posture for a production deployment. Technology choices (host, CI, session store,
monitoring) remain open for Ignite engineering — this section is architectural, not a vendor
prescription.

**Release & configuration**

- CI/CD promotes the Gateway, knowledge corpus, and agent configs through environments with review gates.
- Agent prompts and Squad definitions are version-controlled; changes are tested in staging before promotion, with rollback to a prior version.
- Knowledge sync remains reviewable (diff → approval → deploy); freshness and archive policy are owned by content/ops stakeholders.

**Runtime & resilience**

- Centralized logs/traces with correlation IDs spanning host, Gateway, Vapi, and Intercom; alerts on latency, errors, and handoff failures.
- Vendor timeouts, retries with idempotency, and graceful fallback when Rallio, Vapi, or Intercom degrade.
- Shared session persistence for horizontal scale; single-instance in-memory is MVP only.

**Quality & evaluation**

- Automated agent evaluation: answer accuracy, routing correctness, tool authZ, and escalation behavior against golden scenarios.
- A regression suite runs on prompt / Squad / knowledge changes before production promotion.

**Ownership & support**

- Clear owners for the Gateway runtime, agent prompts, knowledge approvals, and vendor integrations.
- An on-call / support path for agent outages, bad answers, and failed human handoffs.

---

## 9. Open engineering decisions

Intentional open decisions for Ignite engineering input — not deficiencies in the MVP design. The MVP
was scoped to demonstrate the workflow without locking Ignite's stack.

| Area | Decision to validate |
| --- | --- |
| Infrastructure | Preferred hosting, CI/CD, monitoring, and secrets management |
| Identity | Rallio authentication and account authorization integration |
| Agent orchestration | Vapi as the long-term orchestration layer versus an internal framework |
| Session persistence | Preferred shared session infrastructure |
| Intercom | Production escalation and two-way messaging architecture |
| Knowledge | Long-term ingestion, indexing, and retrieval approach |
| Governance | Ownership of prompts, knowledge approvals, releases, and monitoring |

---

## 10. Production readiness checklist

> **Criteria for production — not MVP blockers.** This is what engineering should validate before
> production traffic. None of these items are prerequisites for the current MVP demonstration.

**Security**

- [ ] Rallio identity + account authZ integrated
- [ ] JWT issuer / audience / algorithm policy enforced
- [ ] Vapi callback auth + replay protection
- [ ] Session–conversation tenant binding verified
- [ ] Secrets isolated per environment
- [ ] PII redaction + audit trail defined

**Reliability**

- [ ] Shared session store for multi-instance
- [ ] Timeouts / retries / idempotency on vendors
- [ ] Rate limiting and graceful degradation
- [ ] Intercom escalation state machine defined
- [ ] Failure recovery runbooks for Vapi / Intercom / Rallio

**Observability**

- [ ] Centralized logging with correlation IDs
- [ ] Latency and error dashboards + alerts
- [ ] Agent behavior and routing metrics
- [ ] Cost / token usage monitoring

**Agent quality**

- [ ] Automated accuracy / routing eval suite
- [ ] Tool authorization regression tests
- [ ] Handoff behavior evals
- [ ] Prompt / Squad versioning + rollback drills
- [ ] Knowledge freshness and retrieval quality review

**Operations**

- [ ] Environment promotion path (dev → staging → prod)
- [ ] Knowledge sync approval workflow owned
- [ ] Prompt / Squad change ownership assigned
- [ ] On-call and support escalation path documented
- [ ] Vendor retention and data-handling policy agreed
