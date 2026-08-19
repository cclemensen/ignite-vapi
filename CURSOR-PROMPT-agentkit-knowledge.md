Wire a **`search_knowledge`** retrieval tool into AgentKit so the onboarding agent can answer "what / why / where / how do I find X" questions from the repo knowledge base (`knowledge/onboarding-data-elements.md`). Keep the repo the source of truth — retrieval runs in the Gateway, not Vapi's KB.

## Context

The crawl agent already runs chat through the Gateway with two server tools (`get_context`, `escalate_to_human`). We're adding a third, `search_knowledge`, that searches a curated markdown corpus and returns the matching entries so the model can explain a data element and share its reference link (e.g. "how do I find my Google Ads Customer ID" → the CID entry + `ads.google.com` + the official how-to).

The corpus lives at `knowledge/onboarding-data-elements.md`. Each `###` heading is one data element with **What / Why / Where** and (for access items) a **Reference** line. The corpus is small (~20 entries) and changes rarely, so a lightweight in-memory keyword search is enough for the MVP — no vector DB. Design the module so an embedding-based ranker can drop in later.

Reuse the existing patterns exactly: the contract is the single source of tool schemas; the tool endpoint authenticates with `x-vapi-secret` like the other two; the assistant is created via `vapi/create-assistant.mjs`.

## Files to change

| Path | Action |
|------|--------|
| `packages/contract/src/index.ts` | **Edit.** Add `TOOL_SEARCH_KNOWLEDGE`, its args/result schemas, and a `toolDefinitions` entry. |
| `apps/gateway/src/knowledge.ts` | **Create.** Load + chunk the corpus at boot, substitute placeholders, and expose `searchKnowledge(query, topK)`. |
| `apps/gateway/src/routes/tools.ts` | **Edit.** Add `POST /v1/tools/search_knowledge`, authenticated like the others. |
| `apps/gateway/src/env.ts` | **Edit.** Add `KNOWLEDGE_DIR` (default repo-root `knowledge`) and `KB_ACCESS_EMAIL` (fills the `[onboarding access email]` placeholder). |
| `apps/gateway/registry/onboarding.json` | **Edit.** Add `"search_knowledge"` to `tools`. |
| `apps/gateway/prompts/onboarding.md` | **Edit.** Tell the assistant when to call `search_knowledge`. |
| `apps/gateway/vapi/create-assistant.mjs` | **Edit.** Register the third tool pointing at `/v1/tools/search_knowledge`. |
| `.env.example` / `.env` | **Edit.** Document `KNOWLEDGE_DIR` and `KB_ACCESS_EMAIL`. |

## 1) contract — tool schema

Add alongside the existing tool definitions:

```ts
export const TOOL_SEARCH_KNOWLEDGE = 'search_knowledge';

export const searchKnowledgeArgsSchema = z.object({
  query: z.string().min(1),
  topK: z.number().int().positive().max(5).optional(),
});
export type SearchKnowledgeArgs = z.infer<typeof searchKnowledgeArgsSchema>;

export interface KnowledgeChunk {
  id: string;        // slug of the heading, e.g. 'google-ads-customer-id-cid'
  title: string;     // the ### heading
  category: string;  // the ## section it sits under
  body: string;      // What / Why / Where / Reference, placeholders already resolved
}
export interface SearchKnowledgeResult { chunks: KnowledgeChunk[] }
```

Add to `toolDefinitions`:

```ts
[TOOL_SEARCH_KNOWLEDGE]: {
  name: TOOL_SEARCH_KNOWLEDGE,
  description:
    "Search the onboarding knowledge base for what a data element is, why it's needed, and how/where the client finds or grants it (e.g. Google Ads Customer ID, GA4 access, lead notification emails). Returns the most relevant entries with their reference links.",
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: "The user's question or the item they're asking about." },
      topK: { type: 'number', description: 'Max entries to return (default 3).' },
    },
    required: ['query'],
  },
},
```

## 2) gateway — `knowledge.ts`

- On boot, read every `*.md` under `KNOWLEDGE_DIR`. Split each file into chunks at `###` headings; capture the parent `##` as `category`, the heading as `title`, and everything up to the next `###`/`##` as `body`. Slugify the title for `id`.
- **Resolve placeholders** while loading: replace `[onboarding access email]` with `env.KB_ACCESS_EMAIL` (fall back to a neutral "the access email your onboarding specialist provides" if unset), so the agent never reads the raw placeholder aloud.
- `searchKnowledge(query, topK = 3)`: tokenize the query (lowercase, strip punctuation, drop stopwords), score each chunk by term overlap with a boost for matches in the `title`, and return the top `topK` chunks. Small corpus, so a linear scan is fine.
- Keep the ranker behind a single function so it can be swapped for embeddings later. Load once into memory; expose a `reloadKnowledge()` for future use.

## 3) gateway — `routes/tools.ts`

Add `POST /v1/tools/search_knowledge`:
- Authenticate with the same `x-vapi-secret` check the other tool routes use.
- Parse the Vapi tool-call arguments to get `query` (and optional `topK`) via `searchKnowledgeArgsSchema`.
- Call `searchKnowledge(query, topK)` and return the chunks **in the exact response shape the existing `get_context` route returns** (same Vapi tool-result envelope), so the model receives usable content.
- No session identity needed — this is generic help content, not account data.

## 4) prompt — `prompts/onboarding.md`

Add to the Tools section:

> - `search_knowledge` — call this for any question about **what** a requested item is, **why** we need it, or **how/where** to find or grant it (for example: "how do I find my Google Ads Customer ID", "how do I give you GA4 access", "why do you need my competitors"). Answer from the returned entry in your own words, keep it short, and if the entry includes a **Reference** link, share the access/how-to URL. Prefer calling this over guessing; if nothing relevant comes back, say so and offer `escalate_to_human`.

## 5) `create-assistant.mjs`

Add a third tool to the `tools` array:

```js
{
  type: 'function',
  function: {
    name: 'search_knowledge',
    description:
      "Search the onboarding knowledge base for what a data element is, why it's needed, and how/where the client finds or grants it. Returns the most relevant entries with reference links.",
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: "The user's question or the item they're asking about." },
        topK: { type: 'number', description: 'Max entries to return (default 3).' },
      },
      required: ['query'],
    },
  },
  server: { url: `${base}/v1/tools/search_knowledge`, secret: VAPI_TOOL_SECRET },
},
```

## 6) env

Add to `.env.example` (and the working `.env`):

```
# --- Knowledge base ---
# Directory of markdown the search_knowledge tool indexes (defaults to repo-root knowledge/).
KNOWLEDGE_DIR=
# Fills the [onboarding access email] placeholder in the corpus with your real access address.
KB_ACCESS_EMAIL=
```

`KNOWLEDGE_DIR` default resolves to the repo-root `knowledge/` folder relative to the gateway package.

## Implementation notes

- Corpus stays canonical in the repo; nothing is uploaded to Vapi. This keeps the content versioned and lets you edit `onboarding-data-elements.md` and restart to update the agent.
- Works in `VAPI_MOCK` too: extend the mock transport so a query that matches a knowledge entry returns that entry, so the loop is testable without a key.
- Like the other tools, `search_knowledge` requires the Gateway to be reachable by Vapi (public URL) to fire in a real session — mock mode aside.
- Don't touch `get_context` / `escalate_to_human`; this is additive.

## Output

Asking the agent "how do I find my Google Ads Customer ID?" triggers a `search_knowledge` call, retrieves the Google Ads CID entry, and the agent answers with the top-right-corner steps and the `ads.google.com` / support link — in its own words, concise. Verify: (1) the corpus loads and chunks by `###` heading at boot; (2) `[onboarding access email]` is replaced by `KB_ACCESS_EMAIL`; (3) the tool authenticates with `x-vapi-secret` and returns the same envelope as `get_context`; (4) the contract is the only place the tool schema is defined; (5) `create-assistant.mjs` registers all three tools; (6) mock mode returns a matching entry so it's testable without a key.
