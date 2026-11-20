# Knowledge corpus metadata

The Gateway indexes every `*.md` under `knowledge/` except uppercase docs (`README.md`, `SCHEMA.md`, `GOLDEN_QUESTIONS.md`) and `_archived/`. Chunks split on `###` under a `##` category (see `apps/gateway/src/knowledge.ts`).

## Where metadata comes from

1. `_corpus.json` in a folder sets defaults for every file beneath it (nearest folder wins).
2. A file's `---` frontmatter overrides those defaults.

A file whose merged metadata is missing a required field, or names a brand not in `brands.json`, is **excluded** and logged at boot (`knowledge: <file>: <reason> — excluded`). Nothing is indexed by guesswork.

## Fields

| Field | Required | Values |
|-------|----------|--------|
| `brands` | yes | List of ids from `brands.json`, or `[all]` for universal content. `all` cannot be combined with specific brands. A single `brand` (id or display name) is also accepted. |
| `domain` | yes | `support`, `onboarding`, `demo` |
| `knowledge_type` | yes | `customer` (safe to relay to the customer) or `operational` (internal staff guidance) |
| `state` | yes | `current` (exists today) or `proposed` (future functionality) |
| `review_status` | yes | `draft` or `approved` |
| `services`, `customer_profiles`, `request_types` | no | Lists, reserved for later filtering |
| `source_doc`, `source_section`, `source_url` | no | Provenance; `source_url` is returned with each chunk |

Keep customer and operational content in separate files — metadata applies per file.

## Retrieval rules (enforced in the Gateway, not the prompt)

- **Gates at load.** `domain: demo`, `review_status: draft`, and `state: proposed` content never enters the index unless `KNOWLEDGE_INCLUDE_DEMO` / `KNOWLEDGE_INCLUDE_DRAFT` / `KNOWLEDGE_INCLUDE_PROPOSED` is `true`. Demo defaults on in development only; production refuses to boot with any of them on.
- **Brand filtering.** With a known brand, search returns that brand's entries plus `[all]` entries. With no brand, it returns only `[all]` entries from the top matches and sets `brandClarificationRequired: true` (with `candidateBrands`) when brand-specific entries were withheld.
- **Brand signals, strongest first:** verified host JWT `brand`/`brands` claim → host page context `state.brand` → `brand` tool argument → brand named in the query. Weaker signals can only narrow a verified brand, never widen it. Brand is a content filter only — it never establishes account access or service eligibility.
- **Domain.** Searches default to `support`. Onboarding content is only returned when `domain: onboarding` is passed, or when the calling assistant id is listed in `KNOWLEDGE_ONBOARDING_ASSISTANT_IDS`.
- **Knowledge type.** Searches return `customer` entries by default. `knowledge_type: operational` is honored only when the calling Vapi assistant id is listed in `KNOWLEDGE_OPERATIONAL_ASSISTANT_IDS` — the tool argument alone never grants access.

## Folders

| Folder | brands | domain | Notes |
|--------|--------|--------|-------|
| `five-star-rated/` | `five-star-rated` | support | Synced from help.fivestarrated.com |
| `best-pick-reports/` | `best-pick-reports` | support | Synced from bestpickreports.com/help |
| `onboarding/` | `all` | onboarding | Approved data elements in `data-elements.md`; Meta/Microsoft Ads stay in `pending-verification.md` (`review_status: draft`) until human UI confirmation |
| `ignite-help-desk/` | `ignite-visibility` | support | Phase 2 — customer + operational drafts from Help Desk Scope of Services |
| `socius/` | `socius` | support | Phase 3 — Socius CS drafts |
| `legacy-market-hardware/` | `legacy-market-hardware` | support | Phase 3 — Market Hardware drafts |
| `legacy-jimmy-marketing/` | `legacy-jimmy-marketing` | support | Phase 3 — Jimmy Marketing drafts |
| `legacy-qiigo/` | `legacy-qiigo` | support | Phase 3 — Qiigo drafts (limited source coverage) |
| `rallio-help/` | `all` | support | Synced from [Rallio Help Center](https://intercom.help/ralliohelpcenter/en/) (Intercom Articles API or public JSON fallback) |
| `rallio-intake/` | `all` | support | Phase 4 — Unified Rallio Intake (`state: proposed`, draft); excluded in production |
| `acme/` | `all` | demo | Fictional — excluded in production |

Business review packs: [`docs/knowledge-reviews/`](../docs/knowledge-reviews/).

Open questions: [`docs/knowledge-gaps/REGISTER.md`](../docs/knowledge-gaps/REGISTER.md).
