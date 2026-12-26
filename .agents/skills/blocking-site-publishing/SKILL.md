---
name: blocking-site-publishing
description: >-
  Use when packaging approved BLOCKING editorial manuscripts and generated cartoons into Astro MDX reports/learn guides, glossary JSON entries, sharded release bundles, lossless compressed R2 images, TypeScript catalogs, Whole-Site Shell UI/CSS/API alignment, retry-safe D1/R2 sync with pruning, production builds, and Hono CLI / Cloudflare Workers deployments.
---

# BLOCKING Site Packaging & Release Engineering

This skill isolates **all formatting, metadata syncing, Whole-Site Shell alignment, lossless media compression, database seeding/pruning, build verification, and deployment** into a dedicated packaging pass backed by the modular deterministic CLI under `scripts/editorial/`.

Read [Site Contracts](./references/site-contracts.md) whenever modifying frontmatter, database schemas, CSS prose rules, or Astro/Hono routes.

## Modular CLI Map (`scripts/editorial/`)

- `scripts/editorial-cli.mjs` / `scripts/sync-editorial.mjs` — thin backward-compatible entrypoints
- `scripts/editorial/lib/` — `config.mjs`, `args.mjs`, `fs-utils.mjs`, `frontmatter.mjs`, `content-refs.mjs`, `inventory-index.mjs`, `markdown-checks.mjs`, `cf-exec.mjs` (retry-safe `cf`), `d1-migrate.mjs`, `release-notes.mjs`, `release-checks.mjs`
- `scripts/editorial/stores/` — `mdx-store.mjs` (`report`/`learn`), `editorial-store.mjs` (`roast`/`brief`), `glossary-store.mjs` (`glossary`)
- `scripts/editorial/commands/` — `preflight.mjs`, `inventory.mjs`, `content.mjs`, `scaffold.mjs`, `media.mjs`, `assemble.mjs`, `catalog.mjs`, `sync.mjs`, `release.mjs`
- `scripts/editorial/verifiers/` — `glossary.mjs`, `mdx-content.mjs`, `release-bundle.mjs`, `site-shell.mjs`, `built-output.mjs`, `api-mcp.mjs`

## One-Command Release, Auto-Migration & Release Notes

Prefer the unified orchestrator for repeatable releases (keeps `d1-migrate.mjs` idempotent column migrations, contract checks, post-deploy D1/R2 parity checks, and `RELEASE-NOTES.md` in sync):

```bash
pnpm run editorial:notes -- --date YYYY-MM-DD --write           # Generate RELEASE-NOTES.md + X/Telegram dispatch
pnpm run editorial:release -- --date YYYY-MM-DD --dry-run       # Preview steps & diff (zero writes/deploys)
pnpm run editorial:release -- --date YYYY-MM-DD --notes         # Full local rehearsal (test/check/tsc/sync/build/verify)
pnpm run editorial:release -- --date YYYY-MM-DD --deploy        # Ship live (remote sync + cf deploy + live check + notes)
pnpm run editorial:release -- --date YYYY-MM-DD --check-live --remote  # Read-only production D1/R2 parity smoke check
```

## Content CRUD Reference (`editorial:content`)

Manage all 5 collections (`report`, `learn`, `roast`, `brief`, `glossary`) atomically with `--dry-run`, `--json`, schema validation, inbound-reference delete guards, and automatic `catalog.ts` / `roast-caption.ts` sync:

```bash
pnpm run editorial:content -- report list --sort date --limit 5
pnpm run editorial:content -- learn get <slug> --with-body
pnpm run editorial:content -- brief create --input brief.json --convert-markers --dry-run
pnpm run editorial:content -- roast update <slug> --caption "..." --sync-shards
pnpm run editorial:content -- learn delete <slug> --reindex --dry-run
pnpm run editorial:content -- roast delete <slug> --with-media --sync-shards --dry-run
pnpm run editorial:content -- glossary create --id <id> --term "<Term>" --category "<Cat>" --plain-english "..." --cynics-translation "..." --related a,b --bidirectional --dry-run
pnpm run editorial:content -- glossary delete <id> --clean-related --dry-run
```

Direct shortcuts also work: `node scripts/editorial-cli.mjs <report|learn|roast|brief|glossary> <list|get|create|update|delete> ...`

## Step-by-Step Packaging Runbook

### 1. Package Approved Prose Into Repo Artifacts (Parallel Disjoint Writers)

1. **Reports & Learn MDX (`src/content/{reports,learn}/<slug>.mdx`)**:
   - Insert `import Term from "../../components/editorial/Term.astro";` directly after YAML frontmatter (omit `slug:` from frontmatter).
   - Convert every `[[term-id|surface]]` -> `<Term id="term-id">surface</Term>`.
   - Wrap MDX-hazardous prose tokens outside code fences (e.g., `` `<5%` ``, `` `{expr}` ``) so Astro's MDX compiler never mistakes them for JSX.
   - Keep Report Bento metrics inside card bounds (`label <= 30`, `value <= 10`) without altering underlying figures.
2. **Sharded Release JSONs (`src/data/releases/<YYYY-MM-DD>/direction-*.json`)**:
   - Stage `roastSignals`, `researchBriefs`, and `glossaryAdditions` in disjoint `direction-*.json` shards (note: `assemble.mjs` ignores `fact-ledger.json` automatically).
   - In Brief `summaryMd`, convert every `[[term-id|surface]]` -> `[surface](/glossary/#term-id)` (zero `<Term>` tags).
   - Strip raw Markdown backticks/asterisks from plain-JSX fields (`roastBody`, `caption`, `keyRisks[]`, `telemetry.sources[]`).
   - Keep every `roastSignals[].caption` `<= 140` chars and update `src/lib/roast-caption.ts` `ROAST_CAPTION_FALLBACKS` for all active slugs.

### 2. Whole-Site Shell Parity Gate (Mandatory on Multi-Section / Sitewide Upgrades)

Whenever content direction, visual style, or documented API behavior shifts across the site, inspect and align the site shell alongside content:
- `src/pages/` & `src/components/`: Purge stale hardcoded KPIs, legacy visual metaphors (e.g., monochrome plate copy), or outdated counts.
- `src/styles/app.css`: Confirm prose elements used by new content (e.g., `.editorial-prose pre` for fenced code blocks) have explicit styling.
- `src/server/api.ts`: If guides document live `blocking.net` endpoints (e.g., `/api/mcp` `2026-07-28`), verify backend implementation matches documented behavior.

### 3. Perceptually Lossless Cartoon Compression (`Q88` MozJPEG), Shard Assembly & Catalog Sync

```bash
pnpm run editorial:media /path/to/raw.jpg --slug <roast-slug>              # Default MozJPEG Q88 (~65–72% smaller; pass --lossless for jpegtran or --to-jpg for PNG->JPG)
pnpm run editorial:assemble -- --date YYYY-MM-DD --merge-glossary
pnpm run editorial:catalog -- --write
```

### 4. Local Sync, Build & Deterministic Verification

```bash
pnpm run editorial:sync -- --file src/data/editorial-YYYY-MM-DD.json --prune
pnpm run build
pnpm run editorial:verify:all -- --date YYYY-MM-DD
pnpm exec tsc --noEmit
```

What `editorial:verify:all` enforces automatically (length-neutral SNR policy):
- Glossary schema + zero dangling `related` edges
- MDX frontmatter, `<Term>` resolution, code-fence-aware `[[...]]` check, lightweight regex MDX prose-hazard precheck (`<5%`, `{...}`, unbalanced fences, multi-backtick & multi-line comment aware — real MDX compilation runs in `pnpm run build`), multi-language fenced code-block syntax precheck (`js`/`ts` via `esbuild`, `json`, POSIX `sh`/`bash`, `python3` AST, and `solidity` structure/`IACPHook` `IERC165` check), forbidden URL scan, and `fact-ledger.json` `bannedLegacyTokens` check
- Site Shell parity (per-entry `catalog.ts` verification across `slug`/`title`/`category`/`readingTime`/`publishedAt`/`track`/`stepOrder`, `.editorial-prose pre` presence, zero banned UI placeholders/counts across `.astro`, `.ts`, and `.tsx`)
- Release bundle integrity (duplicate `id` & `slug`, plain-JSX leak check including `*italic*` & markdown links, `caption <= 140` warning, `fact-ledger.json` `bannedLegacyTokens`, forbidden URLs on `caption`/`keyRisks`/`telemetry.sources`, 1-to-1 `prompts/<slug>.json` + `other_requirements` subkeys, local cartoon files)
- Built HTML existence, zero uncompiled `<Term`, exact `llms.txt` counts, built cartoon assets
- 15-step Hono API & MCP batch (`REST` + `MCP 2025-03-26` + `MCP 2026-07-28` positive & strict `-32020 HeaderMismatch` negative checks) + 2 deep response-body assertions (`lookup_glossary_term` actually returns `"http-402"` and latest glossary term)

Per project `AGENTS.md`, verify API/Hono routes exclusively via `pnpm exec hono ...`, never with `curl` or a browser.

### 5. Remote Production Rollout (Auth-Gated + Retry-Safe)

Check auth first (`pnpm exec cf auth whoami`). Never claim production deployment unless authenticated:

```bash
pnpm run editorial:sync -- --file src/data/editorial-YYYY-MM-DD.json --remote --prune
CI=true pnpm exec cf deploy --force --message "Release YYYY-MM-DD: ..."
```

Notes:
- `sync.mjs` automatically retries transient R2/D1 errors (`fetch failed`, `429`, `EPIPE`, `UND_ERR_*`, `502–504`) up to 3 times with exponential backoff; pass `--skip-d1` to resume R2 uploads alone, or `--dry-run --prune` to preview retired D1 rows and paginated R2 orphaned cartoon keys without writing SQL to disk.
- Safety guards refuse empty-bundle pruning (override with `--allow-empty-prune`) and refuse `>50%` mass D1/R2 pruning (override with `--force-prune`).
