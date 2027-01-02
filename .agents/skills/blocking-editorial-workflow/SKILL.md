---
name: blocking-editorial-workflow
description: >-
  Use when planning, researching, creating, reviewing, packaging, or publishing a full cycle of BLOCKING (blocking.net) AI x Blockchain content. Coordinates the decoupled dual-track workflow separating LLM creative/analytical reasoning from modular deterministic CLI tools and site packaging.
---

# BLOCKING Dual-Track Editorial & Publishing Workflow

This master skill orchestrates BLOCKING content cycles around **clean separation of responsibility** between **LLM cognitive intelligence** and **deterministic engineering tools**.

## 1. Division of Labor: LLM Meta-Prompts vs. Modular CLI (`scripts/editorial/`)

| Layer | Owns (High Leverage) | Must Never Do |
| :--- | :--- | :--- |
| **LLM Creative & Audit Skills** (`blocking-topic-scouting`, `blocking-editorial-creation`, `blocking-cartoon-generation`) | Corpus-aware topic scouting & cross-domain collisions, non-consensus thesis discovery, denominator & incentive reasoning, adversarial fact & code auditing, original visual comedy ideation, track-appropriate pedagogy, SNR density edits. | Hand-count characters, eyeball JSX syntax, guess existing site coverage/links, hand-maintain `catalog.ts`, craft D1 SQL / R2 cleanup commands, or follow rigid fill-in-the-blank templates. |
| **Modular Deterministic CLI** (`scripts/editorial/{lib,stores,commands,verifiers}/`) | Read-only corpus inventory, search, overlap dedupe & internal-link kit (`editorial:inventory`), schema-validated referentially-safe CRUD across all 5 collections (`editorial:content` + `stores/`), scaffolding, `fact-ledger.json` banned-token checks, code-fence-aware `[[...]]` & MDX prose-hazard checks, plain-JSX leak detection, lossless `jpegtran`/`oxipng` compression, `catalog.ts` generation, retry-safe D1/R2 sync + `--prune`, built HTML & Hono/MCP verification. | Judge prose quality by length, dictate creative metaphors, or hardcode editorial topics. |

## 2. End-to-End Architecture

```text
Phase 0: Preflight & Optional Working Fact Ledger (`editorial:preflight`)
   ├─> Verify Node, mozjpeg/oxipng, cf auth, content dirs
   └─> Lock cross-direction facts (shared baselines, verified domains,
       approved new glossary IDs, bannedLegacyTokens, and pre-assigned visualStyleSlots)

Phase 0.5: Topic Radar & Corpus Scouting (`blocking-topic-scouting`, `editorial:inventory`)
   ├─> Audit live corpus (`editorial:inventory`), Learn next stepOrder, stale categories & orphan glossary terms
   ├─> Scout 3 orthogonal primary-source lanes & fuse contrastive Fact A × Fact B wedges
   └─> Run `editorial:inventory -- --check "<pitch>"` to prevent duplicates & capture internal link targets

Phase 1: Topic Radar & Excellence Gate (`blocking-editorial-creation`)
   ├─> 3-role panel (Architect + Skeptic + Moderator) debates direction
   └─> Locks Outline + falsifiable Excellence Rubric before any prose starts

Phase 2: Parallel Pure-Flow Drafting & Dedicated Visual Satire
   ├─> Text Authors draft pure-flow manuscripts via `blocking-editorial-creation`
   └─> Creative Visual Directors ideate & compile 5-field `cartoonPrompt` JSON directly for
       `src/content/roasts/<slug>.json` using pre-allocated `visualStyleSlots`, running
       `image-generator` strictly 1 at a time (`blocking-cartoon-generation`)

Phase 3: Independent Adversarial Audit & SNR Polish (`blocking-editorial-creation`)
   ├─> Read-only Fact & Code Reviewer audits claims, denominators, URLs, SDK/CLI syntax & live API parity
   ├─> Any newly discovered canonical facts sync across ALL directions
   └─> Density Editor removes fluff while deepening missing causal mechanisms (length-neutral)

Phase 4: Dedicated Site Packaging & Whole-Site Shell Gate (`blocking-site-publishing`)
   ├─> Disjoint Site Packagers write directly to `src/content/{reports,learn}/*.mdx` and
       per-slug `src/content/{roasts,briefs}/<slug>.json` + `src/content/glossary/terms.json`
   ├─> Whole-Site Shell Gate (required on multi-section/sitewide updates): audit `src/pages/`,
       `src/components/`, `src/styles/app.css`, and `src/server/api.ts` for stale KPIs, copy, CSS, or API drift
   └─> CLI compresses media (`editorial:media`), regenerates catalog (`editorial:catalog -- --write`),
       and validates contracts (`editorial:verify`)

Phase 5: One-Command Zero-Date Release, Notes & Live Verification (`editorial:release`, `editorial:notes`)
   ├─> Rehearse locally (`editorial:release`) with auto D1 migration & verify:all
   ├─> Preview Git-diff ledger entry (`editorial:notes`) from latest `release/*` tag
   └─> Commit cleanly first, then run `editorial:release -- --deploy` (anchor -> additive sync -> cf deploy -> prune -> HTTP probes -> RELEASES.md)
```

## 3. Subagent Routing & Concurrency Guardrails

* **Isolate Roles**: Never merge Text Author + Visual Director + Site Packager in one context.
  * Topic Scouts load `blocking-topic-scouting` (must run `editorial:inventory` before web search and `--check` before proposing directions).
  * Panelists, Text Authors, Fact/Code Reviewers, and Density Editors load `blocking-editorial-creation`.
  * Visual Directors load `blocking-cartoon-generation` (pre-assigned disjoint `visualStyleSlots` by Coordinator; `image-generator` runs **1 call at a time** to prevent `HTTP 503`).
  * Site Packagers load `blocking-site-publishing` on disjoint write sets (`src/content/reports/*.mdx`, `src/content/learn/*.mdx`, `src/content/roasts/<slug>.json`, `src/content/briefs/<slug>.json`, `src/lib/roast-caption.ts`).
* **Never share one writable JSON across parallel writers**: Each Roast and Brief lives in its own per-slug JSON under `src/content/{roasts,briefs}/<slug>.json` (Single Source of Truth — zero date-batch shards or `assemble` step).
* See [Handoff Contract](./references/handoff-contract.md) for the exact Creative-to-Packager boundary.

## 4. Quick Command Reference (`scripts/editorial/`)

Single Source of Truth lives under `src/content/{reports,learn,roasts,briefs,glossary}` (zero date-batch snapshots, zero `carryforward`, zero `assemble`).

```bash
pnpm run editorial:preflight
pnpm run editorial:inventory
pnpm run editorial:inventory -- --check "<candidate topic pitch>"
pnpm run editorial:content -- report list --sort date --limit 5
pnpm run editorial:content -- glossary create --input term.json --bidirectional --dry-run
pnpm run editorial:content -- learn delete <slug> --reindex --dry-run
pnpm run editorial:scaffold -- --kind <report|learn|roast|brief> --slug <slug>
pnpm run editorial:media /path/to/raw.jpg -- --slug <roast-slug>
pnpm run editorial:catalog -- --write
pnpm run editorial:sync -- --prune
pnpm run editorial:notes
pnpm run editorial:release -- --dry-run --deploy
pnpm run editorial:release -- --deploy
pnpm run editorial:release -- --check-live --remote
pnpm run editorial:rollback
pnpm run build && pnpm run editorial:verify:all
```
