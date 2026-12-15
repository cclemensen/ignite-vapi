# Rallio platform help (synced corpus)

Customer-facing source: [Rallio Help Center](https://intercom.help/ralliohelpcenter/en/).

This folder is **generated**. Do not hand-edit article `.md` files; changes will be overwritten on the next sync. Distinct from [`knowledge/rallio-intake/`](../rallio-intake/) (proposed ticketing portal design).

Retrieval metadata (`brands: [all]`, `domain: support`, …) comes from [`_corpus.json`](./_corpus.json). Platform how-tos are available for every customer brand (and when brand is unknown).

## Re-run sync locally

```bash
pnpm install
pnpm sync:rallio-help
```

Dry run (no writes):

```bash
node scripts/sync-rallio-help.mjs --dry-run
```

## How it works

1. **Preferred:** Intercom Articles API (`GET /articles`) with **`INTERCOM_ARTICLES_TOKEN` only**, filtered to published public `ralliohelpcenter` articles. Use a production (or read-only) workspace token for this variable.
2. **Not used:** `INTERCOM_ACCESS_TOKEN` (Rallio [TEST] POC handoff) — Gateway conversations only; the sync script never reads it.
3. **Fallback:** Public Help Center JSON — discover collections from the home page, fetch `collections/{id}.json` and each `articles/{id}.json`, convert Intercom blocks → markdown.
4. Normalizes headings for the Gateway `###` chunker; writes [`.sync-manifest.json`](./.sync-manifest.json); archives removed URLs under `_archived/`.
5. Keeps article screenshots as `![Screenshot](…)` lines after the steps they show. Intercom signs image links and the signatures expire, so the sync stores the link without its query string (the `/i/o/<id>/` path is permanent). The Gateway keeps screenshots out of what the model reads, attaches up to 3 per source to answers, and swaps in a currently signed link read from the public article page at answer time.

Restricted-audience Intercom articles are **not** synced in v1.

## Known gaps

- Empty public sitemap (`intercom.help/.../sitemap.xml`) — discovery uses collection JSON instead.
- Role collections (Hub User vs Location Admin) are stored as `category` only; no role-based retrieval filter yet.
- `support-contact` (`9044670`) returns an empty public JSON body and is skipped (see GAP-RH-04).

## CI

GitHub Actions workflow `.github/workflows/sync-knowledge.yml` runs monthly (and on demand) and includes this sync when opening the help-corpus PR.
