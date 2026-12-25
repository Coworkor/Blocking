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
| **Modular Deterministic CLI** (`scripts/editorial/{lib,stores,commands,verifiers}/`) | Read-only corpus inventory, search, overlap dedupe & internal-link kit (`editorial:inventory`), schema-validated referentially-safe CRUD across all 5 collections (`editorial:content` + `stores/`), scaffolding, `fact-ledger.json` banned-token checks, code-fence-aware `[[...]]` & MDX prose-hazard checks, plain-JSX leak detection, lossless `jpegtran`/`oxipng` compression, shard assembly, `catalog.ts` generation, retry-safe D1/R2 sync + `--prune`, built HTML & Hono/MCP verification. | Judge prose quality by length, dictate creative metaphors, or hardcode editorial topics. |

## 2. End-to-End Architecture

```text
Phase 0: Preflight & Shared Fact Ledger (`editorial:preflight`, `editorial:scaffold --kind fact-ledger`)
   ├─> Verify Node, mozjpeg/oxipng, cf auth, release folder
   └─> Lock cross-direction `fact-ledger.json` (shared baselines, verified domains,
       approved new glossary IDs, bannedLegacyTokens, and pre-assigned visualStyleSlots)

Phase 0.5: Topic Radar & Corpus Scouting (`blocking-topic-scouting`, `editorial:inventory`)
   ├─> Audit live corpus (`editorial:inventory`), Learn next stepOrder, stale categories & orphan glossary terms
   ├─> Scout 3 orthogonal primary-source lanes & fuse contrastive Fact A × Fact B wedges
   └─> Run `editorial:inventory -- --check "<pitch>"` to prevent duplicates & capture internal link targets

Phase 1: Topic Radar & Excellence Gate (`blocking-editorial-creation`)
   ├─> 3-role panel (Architect + Skeptic + Moderator) debates direction
   └─> Locks Outline + falsifiable Excellence Rubric before any prose starts

Phase 2: Parallel Pure-Flow Drafting & Dedicated Visual Satire
   ├─> Text Authors draft pure-flow manuscripts (`manuscripts/*.md`) via `blocking-editorial-creation`
   └─> Creative Visual Directors ideate & compile 5-field JSON (`prompts/<slug>.json`) using
       pre-allocated `visualStyleSlots`, running `image-generator` strictly 1 at a time (`blocking-cartoon-generation`)

Phase 3: Independent Adversarial Audit & SNR Polish (`blocking-editorial-creation`)
   ├─> Read-only Fact & Code Reviewer audits claims, denominators, URLs, SDK/CLI syntax & live API parity
   ├─> Any newly discovered canonical facts sync back into `fact-ledger.json` across ALL directions
   └─> Density Editor removes fluff while deepening missing causal mechanisms (length-neutral)

Phase 4: Dedicated Site Packaging & Whole-Site Shell Gate (`blocking-site-publishing`)
   ├─> Disjoint Site Packagers convert manuscripts -> MDX + sharded `direction-*.json`
   ├─> Whole-Site Shell Gate (required on multi-section/sitewide updates): audit `src/pages/`,
       `src/components/`, `src/styles/app.css`, and `src/server/api.ts` for stale KPIs, copy, CSS, or API drift
   └─> CLI compresses media (`editorial:media`), merges shards (`editorial:assemble`),
       regenerates catalog (`editorial:catalog -- --write`), and validates contracts (`editorial:verify`)

Phase 5: One-Command Release, Notes & Live Verification (`editorial:release`, `editorial:notes`)
   ├─> Rehearse locally (`editorial:release -- --date YYYY-MM-DD --notes`) with auto D1 migration & verify:all
   ├─> Generate `RELEASE-NOTES.md` (+ X/Telegram dispatch) from release diff
   └─> If `cf auth whoami` reports authenticated: `--deploy` runs remote sync, `cf deploy` & live D1/R2 parity check
```

## 3. Subagent Routing & Concurrency Guardrails

* **Isolate Roles**: Never merge Text Author + Visual Director + Site Packager in one context.
  * Topic Scouts load `blocking-topic-scouting` (must run `editorial:inventory` before web search and `--check` before proposing directions).
  * Panelists, Text Authors, Fact/Code Reviewers, and Density Editors load `blocking-editorial-creation`.
  * Visual Directors load `blocking-cartoon-generation` (pre-assigned disjoint `visualStyleSlots` by Coordinator; `image-generator` runs **1 call at a time** to prevent `HTTP 503`).
  * Site Packagers load `blocking-site-publishing` on disjoint write sets (`reports/*.mdx`, `learn/*.mdx`, `direction-*.json` + `roast-caption.ts`).
* **Never share one writable JSON across parallel writers**: Shard under `src/data/releases/<YYYY-MM-DD>/direction-<x>.json` and aggregate with `pnpm run editorial:assemble`.
* See [Handoff Contract](./references/handoff-contract.md) for the exact Creative-to-Packager boundary.

## 4. Quick Command Reference (`scripts/editorial/`)

```bash
pnpm run editorial:preflight -- --date YYYY-MM-DD
pnpm run editorial:inventory
pnpm run editorial:inventory -- --check "<candidate topic pitch>"
pnpm run editorial:content -- report list --sort date --limit 5
pnpm run editorial:content -- glossary create --input term.json --bidirectional --dry-run
pnpm run editorial:content -- learn delete <slug> --reindex --dry-run
pnpm run editorial:scaffold -- --kind fact-ledger --date YYYY-MM-DD
pnpm run editorial:scaffold -- --kind manuscript --date YYYY-MM-DD --direction A --topic "..."
pnpm run editorial:media /path/to/raw.jpg --slug <roast-slug>
pnpm run editorial:assemble -- --date YYYY-MM-DD --merge-glossary
pnpm run editorial:catalog -- --write
pnpm run editorial:sync -- --file src/data/editorial-YYYY-MM-DD.json --prune
pnpm run editorial:notes -- --date YYYY-MM-DD --write
pnpm run editorial:release -- --date YYYY-MM-DD --dry-run
pnpm run editorial:release -- --date YYYY-MM-DD --deploy
pnpm run editorial:release -- --date YYYY-MM-DD --check-live --remote
pnpm run build && pnpm run editorial:verify:all -- --date YYYY-MM-DD
```
