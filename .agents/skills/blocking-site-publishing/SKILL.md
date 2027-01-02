---
name: blocking-site-publishing
description: >-
  Use when packaging approved BLOCKING editorial manuscripts and generated cartoons into Astro MDX reports/learn guides, glossary JSON entries, per-slug JSON roasts/briefs, visually lossless Q88 MozJPEG R2 images, TypeScript catalogs, Whole-Site Shell UI/CSS/API alignment, retry-safe D1/R2 sync with pruning, production builds, and Hono CLI / Cloudflare Workers deployments.
---

# BLOCKING Site Packaging & Release Engineering

This skill owns **SSoT packaging, referential-integrity CRUD, Whole-Site Shell & Methodology Handbook `/about/` parity, perceptually lossless Q88 MozJPEG transcoding, idempotent D1 schema-diff migration, two-phase additive-deploy-prune cutover, and immutable rollback verification** via `scripts/editorial/`.

Read [Site Contracts](./references/site-contracts.md) whenever modifying frontmatter, database schemas, CSS prose rules, or Astro/Hono routes.

## Modular CLI Map (`scripts/editorial/`)

- `scripts/editorial-cli.mjs` / `scripts/sync-editorial.mjs` — thin backward-compatible entrypoints
- `scripts/editorial/lib/` — `config.mjs`, `args.mjs`, `fs-utils.mjs`, `frontmatter.mjs`, `content-refs.mjs`, `inventory-index.mjs`, `markdown-checks.mjs`, `cf-exec.mjs` (retry-safe `cf`), `d1-migrate.mjs`, `release-notes.mjs`, `release-checks.mjs`
- `scripts/editorial/stores/` — `mdx-store.mjs` (`report`/`learn`), `editorial-store.mjs` (`roast`/`brief`), `glossary-store.mjs` (`glossary`)
- `scripts/editorial/commands/` — `preflight.mjs`, `inventory.mjs`, `content.mjs`, `scaffold.mjs`, `media.mjs`, `catalog.mjs`, `sync.mjs`, `release.mjs`, `rollback.mjs`
- `scripts/editorial/verifiers/` — `glossary.mjs`, `mdx-content.mjs`, `editorial-content.mjs`, `site-shell.mjs`, `built-output.mjs`, `api-mcp.mjs`

## Zero-Date Release Cutover, Rollback Anchors & Storage Parity

Operate directly on the `src/content/` Single Source of Truth (zero `--date` flags). `--deploy` enforces clean-tree immutability, captures **immutable rollback anchors** (active Worker Version ID + D1 Time Travel bookmark), runs **content-addressed MD5/ETag delta sync** and a **two-phase additive-deploy-prune cutover** (`additive upsert -> cf deploy -> post-deploy prune`), verifies storage parity + live HTTP/MIME probes (including `/about/#scoring-verdicts`), and prepends `RELEASES.md`:

```bash
pnpm run editorial:notes                                    # Preview Git-diff entry for next release/* tag
pnpm run editorial:release -- --dry-run --deploy            # Preview two-phase deploy plan & clean-tree status
pnpm run editorial:release                                  # Full local rehearsal (test/check/tsc/sync/build/verify)
pnpm run editorial:release -- --deploy                      # Ship live (anchor -> additive sync -> deploy -> prune -> HTTP probes -> RELEASES.md)
pnpm run editorial:release -- --check-live --remote         # Read-only D1/R2 parity + live HTTP smoke check
pnpm run editorial:rollback                                 # Preview rollback from latest RELEASES.md entry (add --force to execute)
pnpm run hooks:install                                      # Activate repo .githooks/ (pre-commit + pre-push)
```

## Content CRUD Reference (`editorial:content`)

Manage all 5 collections (`report`, `learn`, `roast`, `brief`, `glossary`) atomically with `--dry-run`, `--json`, schema validation, inbound-reference delete guards, and automatic `catalog.ts` / `roast-caption.ts` sync:

```bash
pnpm run editorial:content -- report list --sort date --limit 5
pnpm run editorial:content -- learn get <slug> --with-body
pnpm run editorial:content -- brief create --input brief.json --convert-markers --dry-run
pnpm run editorial:content -- roast update <slug> --caption "..."
pnpm run editorial:content -- learn delete <slug> --reindex --dry-run
pnpm run editorial:content -- roast delete <slug> --with-media --dry-run
pnpm run editorial:content -- glossary create --id <id> --term "<Term>" --category "<Cat>" --plain-english "..." --cynics-translation "..." --related a,b --bidirectional --dry-run
pnpm run editorial:content -- glossary delete <id> --clean-related --dry-run
```

Direct shortcuts also work: `node scripts/editorial-cli.mjs <report|learn|roast|brief|glossary> <list|get|create|update|delete> ...`

## Step-by-Step Packaging Runbook

### 1. Package Approved Prose Into Repo Artifacts (Parallel Disjoint Writers)

1. **Reports & Learn MDX (`src/content/{reports,learn}/<slug>.mdx`)**:
   - Insert `import Term from "../../components/editorial/Term.astro";` directly after YAML frontmatter (omit `slug:` from frontmatter).
   - Convert every `[[term-id|surface]]` -> `<Term id="term-id">surface</Term>`.
   - Wrap MDX-hazardous prose tokens outside code fences (e.g., `` `<5%` ``, `` `{expr}` ``; write inline math in code spans like `` `P = 2^31 - 2^27 + 1` `` rather than raw LaTeX `{...}` braces) so Astro's MDX compiler never mistakes them for JSX, while avoiding backticks around plain prose numbers/versions (`v3.1.0`, `$10B+`).
   - Recalibrate `readingTime` / `duration` after major SNR expansions to match `estimateReadingMinutes()` (`~210 wpm` + code-line allowance) within `<= 2 min`, and keep Report Bento metrics inside card bounds (`label <= 30`, `value <= 10`).
   - **Curriculum Chain Back-Patching**: Whenever packaging a new Learn guide at `stepOrder: N` (`N > 1`), inspect and update Step `N-1`'s `Next Step` block so learners have a forward link to Step `N`.
2. **Per-Slug Roast & Brief JSONs (`src/content/{roasts,briefs}/<slug>.json`)**:
   - Store each Roast and Brief as its own Single-Source-of-Truth JSON file (no date-batch folders, no `carryforward`, no `editorial:assemble`).
   - Embed the canonical 5-field `cartoonPrompt` JSON object directly inside `src/content/roasts/<slug>.json`.
   - In Brief `summaryMd`, convert every `[[term-id|surface]]` -> `[surface](/glossary/#term-id)` (zero `<Term>` tags) and keep plain currency, dates, and corporate names free of monospace backticks.
   - Strip raw Markdown backticks/asterisks from plain-JSX fields (`roastBody`, `caption`, `keyRisks[]`, `telemetry.sources[]`).
   - Keep every roast `caption` `<= 140` chars and update `src/lib/roast-caption.ts` `ROAST_CAPTION_FALLBACKS` for all active slugs.

### 2. Whole-Site Shell Parity Gate (Mandatory on Multi-Section / Sitewide Upgrades)

Whenever content direction, visual style, or documented API behavior shifts across the site, inspect and align the site shell alongside content:
- `src/pages/` & `src/components/`: Purge stale hardcoded KPIs, legacy visual metaphors (e.g., monochrome plate copy), or outdated counts. Keep `src/pages/about.astro` (Methodology Handbook) in lockstep whenever `BRIEF_VERDICTS`, `ROAST_STAMPS`, or scoring/disclosure contracts change.
- `src/styles/app.css`: Confirm prose elements used by new content (e.g., `.editorial-prose pre` for fenced code blocks) have explicit styling.
- `src/server/api.ts`: If guides document live `blocking.net` endpoints (e.g., `/api/mcp` `2026-07-28`), verify backend implementation matches documented behavior.

### 3. Perceptually Lossless Q88 MozJPEG Transcoding & Catalog Sync

```bash
pnpm run editorial:media /path/to/raw.jpg -- --slug <roast-slug>           # Default MozJPEG Q88 (~65–72% smaller; pass --lossless for jpegtran or --to-jpg for PNG->JPG)
pnpm run editorial:catalog -- --write
```

### 4. Local Sync, Build & Deterministic Verification

*(Execution note: in non-login `/bin/sh` runners on macOS, export `PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"` first so `node` and `pnpm` resolve cleanly; always verify exact line numbers before line-range edits.)*

```bash
pnpm test
pnpm run check
pnpm exec tsc --noEmit
pnpm run editorial:sync -- --prune
pnpm run build
pnpm run editorial:verify:all
```

What `editorial:verify:all` enforces automatically (length-neutral SNR policy):
- Glossary schema + zero dangling `related` edges
- MDX frontmatter, `readingTime`/`duration` drift, `<Term>` resolution, code-fence-aware `[[...]]` check, MDX prose-hazard precheck (`<5%`, `{...}`, unbalanced fences), plain-number/version backtick abuse warning, multi-language fenced code-block syntax precheck (`js`/`ts` via `esbuild`, `json`, POSIX `sh`/`bash`, `python3` AST, and `solidity` structure/`pragma`/`IACPHook` `IERC165` check), forbidden URL scan
- Site Shell parity (per-entry `catalog.ts` verification across `slug`/`title`/`category`/`readingTime`/`publishedAt`/`track`/`stepOrder`, `.editorial-prose pre` presence, zero banned UI placeholders/counts across `.astro`, `.ts`, and `.tsx`)
- Per-slug roast & brief JSON integrity (`src/content/{roasts,briefs}/<slug>.json`, duplicate `id` & `slug`, embedded 5-field `cartoonPrompt` + `other_requirements` subkeys, plain-JSX leak check including `*italic*` & markdown links, `caption <= 140` warning, `Meanwhile,` collage splice warning, Brief plain-number/comparison backtick warning, forbidden URLs on `caption`/`keyRisks`/`telemetry.sources`, local cartoon files)
- Built HTML & `.md` / `llms-full.txt` existence, zero uncompiled `<Term`, exact `llms.txt` counts, built cartoon assets
- 22-step Hono API & MCP batch (`REST` + `MCP 2025-03-26` + `MCP 2026-07-28` positive & strict `-32020 HeaderMismatch` negative checks) + 3 deep response-body assertions

Per project `AGENTS.md`, verify API/Hono routes exclusively via `pnpm exec hono ...`, never with `curl` or a browser.

### 5. Clean-Tree Release, Separate `RELEASES.md` Commit, Tag & Rollback Workflow

1. **Commit Content First (Never Deploy Dirty, Never `--amend` Published Receipts)**: `editorial:release --deploy` refuses uncommitted changes by default (pass `--allow-dirty` only for emergencies). Commit changes first, run `--deploy` (which diffs from the latest `release/*` tag and prepends the clean SHA + rollback anchors into `RELEASES.md`), and then commit `RELEASES.md` as a **separate follow-up commit** with an annotated tag:

```bash
git add ... && git commit -m "content: ..."
pnpm run editorial:release -- --deploy
git add RELEASES.md && git commit -m "docs(release): record release/<tag>" && git tag -a release/<tag> -m "BLOCKING release/<tag>" && git push && git push --tags
```

2. **CI & Git Hooks**: `.github/workflows/ci.yml` runs `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm run check`, `tsc --noEmit`, `pnpm run build`, and `editorial:verify:all` on pushes/PRs to `main`. Run `pnpm run hooks:install` locally to enable `.githooks/pre-commit` (blocks `+dirty` SHAs in `RELEASES.md`, obvious secrets, runs fast offline `editorial:verify` on content/data edits) and `.githooks/pre-push` (`test + check + tsc`).
3. **Rollback**: Preview latest rollback with `pnpm run editorial:rollback` (zero arguments; execute Worker rollback with `--force`; opt into D1 Time Travel restore with `--restore-d1 --force`).
4. **Restricted Agent Sandbox Fallback (`EPERM 127.0.0.1` / `POLICY_DECISION_DENY`)**: If the host sandbox blocks loopback sockets or outbound network, run all offline gates (`pnpm test`, `pnpm run check`, `pnpm exec tsc --noEmit`, `pnpm run build`, `pnpm run editorial:verify:all`), commit locally, and hand the user the exact `--deploy` + follow-up `docs(release)` commit/tag command.
