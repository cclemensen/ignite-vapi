# Best Pick Reports business help (synced corpus)

Customer-facing source: [Best Pick Reports — Business Help](https://www.bestpickreports.com/help) (`/help/business/*` only; homeowner articles are excluded).

This folder is **generated**. Do not hand-edit article `.md` files; changes will be overwritten on the next sync.

## Re-run sync locally

```bash
pnpm install
pnpm sync:bpr-help
```

Dry run:

```bash
node scripts/sync-bpr-help.mjs --dry-run
```

## How it works

1. Reads `https://www.bestpickreports.com/sitemaps/help.xml`
2. Filters URLs under `/help/business/`
3. Extracts Nuxt `main article.prose` → Markdown with `##` / `###` for the Gateway chunker
4. Archives removed sitemap URLs under `_archived/`

Each file includes `brand: "Best Pick Reports"` in frontmatter. The agent should prefer chunks whose `source_url` matches the customer's directory brand (BPR vs FSR) when both corpora return similar topics.

## If extraction breaks

Site template changes can break selectors in `scripts/sync-bpr-help.mjs`. Escalate to engineering; CX should continue editing the public help center as usual.

## CI

`.github/workflows/sync-knowledge.yml` runs monthly (with FSR sync) and opens a PR when either corpus changes.