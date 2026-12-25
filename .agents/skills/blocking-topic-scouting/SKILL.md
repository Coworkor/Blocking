---
name: blocking-topic-scouting
description: >-
  Use when scouting recent AI x Blockchain news, discovering non-consensus topic directions, auditing existing BLOCKING site coverage with editorial:inventory to avoid duplicate topics, planning serialized Learn/Report continuations, harvesting evergreen glossary terms, or assembling verified primary-source candidate fact cards before Phase 1 outline panels.
---

# BLOCKING Topic Scouting & Corpus Radar (Phase 0.5)

Great issues are won **before** outlining starts. Do not chase single-headline outrage or guess what the site already covers—pair a live corpus gap check (`editorial:inventory`) with heterogeneous primary-source collisions so every new release compounds BLOCKING's knowledge graph.

Read [Contrastive Scouting Meta-Prompts](./references/scouting-meta-prompts.md) before proposing any new topic slate.

## 1. Stage 1 — Corpus Gap & Anti-Duplication Preflight (CLI-First)

Always inspect the existing site **before** running web searches:

```bash
pnpm run editorial:inventory            # coverage, track next steps, stance balance, orphan terms
pnpm run editorial:inventory -- --json  # structured snapshot for programmatic planning
```

Record four constraints from the snapshot:
1. **Learn Track Slots:** Next `stepOrder` on `beginner`, `builder`, and `skeptic` tracks so new guides extend a sequence rather than duplicating an existing lesson.
2. **Report Category Recency:** Which categories were just covered (avoid back-to-back repeats unless framing a distinct update) and which core themes are stale.
3. **Verdict / Stance Balance & Recent Cartoon Styles:** Check recent `roastStamps`, `briefVerdicts`, and `visualStyleSlots` so the next batch does not collapse into monotone doom or repeat visual aesthetics.
4. **Orphan & Under-Linked Glossary Terms:** Note `0`-citation terms worth weaving into upcoming pieces via `[[term-id|surface]]`.

## 2. Stage 2 — 3-Lane Heterogeneous Primary Scouting

Break out of the crypto-media echo chamber by pulling raw signals from **at least three orthogonal primary-source lanes**:
- **Lane A (AI Labs, Open Weights & Independent Evaluators):** Official GitHub repos/commits, model/open-weight releases, independent safety or cryptography audits (e.g., METR, Symbolic Software, academic papers).
- **Lane B (On-Chain Governance, Standards & Incident Forensics):** DAO governance forums, BIP/EIP/IIP/SIMD proposals, open payment/agent specs (`x402`, ERC registries), protocol post-mortems.
- **Lane C (Macro Capital, Payments, Energy & Security Telemetry):** AI IPO / equity-rotation disclosures, enterprise payment coalitions, annual crime/theft telemetry (Chainalysis, custody advisories), power/compute filings.

## 3. Stage 3 — Contrastive Collision & 5 Hard Admission Gates

Never pitch a lone press release or viral thread. Fuse **`Fact A × Fact B -> Non-Consensus Wedge`** and pass every candidate direction through five falsifiable gates:

1. **Dedupe & Continuity Gate:** Run `pnpm run editorial:inventory -- --check "<candidate topic pitch>"`.
   - `HIGH_OVERLAP`: Either pivot to an unaddressed mechanism or frame explicitly as a dated sequel/update linking the prior piece.
   - `ADJACENT_SERIES` / `CLEAR`: Carry the printed `internalLinks` straight into `fact-ledger.json` and Phase 1 outlining.
2. **Primary-Source & Denominator Gate:** Require `>= 2` directly verified canonical `https://` URLs (never guessed deep subpaths) plus explicit numerator/denominator math. Flag overlapping subsets immediately (e.g., never add or subtract overlapping slices like Binance `~$6.4B` and DPRK `~$8B` inside a `$10B+` total as if disjoint). Drop or downgrade any lead lacking primary receipts.
3. **1.5-Second Visual Satire Pre-Check (Roast Candidates):** Test whether the systemic irony collapses into `<= 3` concrete foreground actors/props readable at mobile width. If it needs a paragraph to explain the joke, route it to Brief/Report instead of wasting a cartoon slot.
4. **Hot Hook + Evergreen Bone Rule:** Pair every timely 48h–7d news hook with a reusable framework (Report matrix / Learn audit checklist or runnable script) or a timeless Glossary concept (`editorial:inventory -- --type glossary` to confirm zero ID collision).
5. **Portfolio Stance & Visual Style Balance:** Across a 3–4 direction batch, balance skeptical takedowns (`INFRASTRUCTURE COPE`, `STRUCTURAL RISK`, `HIGH HYPE / LOW PROOF`) with empirically earned builder progress (`SHIPPING CODE`, `PROCEED WITH GUARDRAILS`), and pre-allocate disjoint `visualStyleSlots` distinct from the latest release.

## 4. Stage 4 — Format Routing & `fact-ledger.json` Handoff

Route each admitted direction by **information-density shape**, not arbitrary word count:
- **Quantitative cross-protocol thesis / multi-actor trade-off** → **Deep Dive Report**
- **Repeatable engineering or forensic workflow with runnable code** → **Learn Hub Guide** (assigned next `stepOrder` on its track)
- **Sharp incentive contradiction with high visual irony** → **Daily Roast** (plus **Research Brief** for plumbing table + watchlist)
- **Recurring mechanism name** → **Glossary Term** (collision-free ID)

Deliver a tight proposal packet containing: `Fact A × Fact B` collision wedge, `editorial:inventory -- --check` risk status + internal link targets, verified primary `https://` URLs, denominator caveats, recommended format & stance mix, and candidate Glossary IDs. Once approved, seed `src/data/releases/<YYYY-MM-DD>/fact-ledger.json` via `pnpm run editorial:scaffold -- --kind fact-ledger --date YYYY-MM-DD` and hand off to `blocking-editorial-creation` (Phase 1 outline panels).
