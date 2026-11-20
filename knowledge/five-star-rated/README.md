# Five Star Rated business help (synced corpus)

Customer-facing source: [Five Star Rated — Business](https://help.fivestarrated.com/business/).

This folder is **generated**. Do not hand-edit article `.md` files; changes will be overwritten on the next sync. For Ignite-only notes that must not be overwritten, add files under `_overrides/` (not implemented in v1 — use squad prompt or a future override path).

## Re-run sync locally

```bash
pnpm install
pnpm sync:fsr-help
```

Dry run (no writes):

```bash
node scripts/sync-fsr-help.mjs --dry-run
```

## How it works

1. Reads `https://help.fivestarrated.com/bpr_business-sitemap.xml`
2. Fetches only URLs whose `lastmod` is newer than [`.sync-manifest.json`](./.sync-manifest.json) (or missing local files)
3. Extracts WordPress `article .entry-content` → Markdown with `##` / `###` headings for the Gateway chunker
4. Archives removed sitemap URLs under `_archived/`
5. Restores Cloudflare-obfuscated emails (`[email protected]`) to real `mailto:` links

After you commit and deploy, the Gateway loads these files at boot (`search_knowledge`). Retrieval metadata (`brands: [five-star-rated]`, `domain: support`, …) comes from `_corpus.json`; see `knowledge/SCHEMA.md`. Searches only return these articles when the customer's brand is Five Star Rated.

## Known gaps

- `guarantee-claims` currently returns HTTP 500 from the help center; sync skips it until the page is fixed upstream.

## If extraction breaks

WordPress theme changes can break the HTML selectors in `scripts/sync-fsr-help.mjs`. Escalate to engineering; CX should continue editing the public help center as usual.

## CI

GitHub Actions workflow `.github/workflows/sync-knowledge.yml` runs monthly (and on demand) and opens a PR when FSR or BPR corpora change.