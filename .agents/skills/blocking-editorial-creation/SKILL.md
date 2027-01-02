---
name: blocking-editorial-creation
description: >-
  Use when running Phase 1 3-member outline panels, locking Excellence Rubrics, drafting pure-flow manuscripts (reports, learn guides, briefs, roasts), or executing independent fact-checking, code/SDK verification, and length-neutral Signal-to-Noise density edits without mixing in Astro, JSX, CSS, or image prompt engineering. (For initial topic discovery, corpus gap checks, and deduplication, use `blocking-topic-scouting` + `editorial:inventory` first.)
---

# BLOCKING Editorial Creation (Pure-Flow Cognitive Track)

This track focuses 100% on **analytical rigor, causal mechanisms, empirical grounding, runnable engineering truth, and satirical precision**. Leave all `.mdx` imports, `<Term>` JSX, `catalog.ts`, CSS, and D1 SQL to `blocking-site-publishing` and `scripts/editorial/`.

Read [Excellence Rubrics & Few-Shot Meta-Prompts](./references/excellence-rubrics.md) before convening any panel, drafting prose, or running an audit.

## 1. Phase 1: Panel Debate, Shared Fact Ledger & Excellence Gate

Before drafting begins, convene a 3-role panel (`Technical Architect`, `Forensic Skeptic`, `Editorial Moderator`) and lock four artifacts:
1. **Shared Fact Ledger (`fact-ledger.json`)**: Record every shared metric, denominator, second-order derived figure (e.g., effective YTM, daily throughput ceiling), protocol chronology, and verified primary domain/URL so parallel directions never drift apart.
2. **Corpus Continuity & Internal Links (`editorial:inventory`)**: Run `pnpm run editorial:inventory -- --check "<topic>"` (or `--links`) before locking the outline so panelists explicitly differentiate from prior coverage, target the right Learn `stepOrder` (including updating Step `N-1`'s forward link), and embed verified internal link anchors.
3. **Structural Thesis Wedge & Cross-Format Altitude Separation**: Name the exact consensus misconception and the verifiable physical, cryptographic, or economic mechanism separating signal from narrative. Whenever a topic spawns both a ~500-word **Research Brief** and a flagship **Deep Dive Report**, forbid linear expansion of the Brief outline—the Report must climb an analytical tier via algebraic/circuit or financial derivations, an inspectable code/contract/protocol artifact, a structural steelman trilemma explaining *why* rational builders accept the trade-off, and cross-system dependency loops with adjacent events.
4. **Format Excellence Rubric**: Define falsifiable acceptance bars specific to the deliverable (see few-shot exemplars in `./references/excellence-rubrics.md`).

## 2. Phase 2: Pure-Flow Drafting (Principles Over Rigid Templates)

Draft pure-flow manuscripts in working scratch space (never commit dated `src/data/releases/` folders) before handing off to `blocking-site-publishing` for direct packaging into `src/content/`:
- **Denominator-First & Inline Second-Order Math**: Never print a floating percentage, TVL, TPS, or bond coupon without its baseline, sample scope, and `As-Of` date—and never leave second-order arithmetic as "an exercise for the reader" (e.g., compute implied queue-backlog days from `proofs/block × blocks/day`, effective YTM from OID discounts, and annualized revenue-to-coupon coverage ratios right in the prose).
- **Causal Mechanism Bridges Over `"Meanwhile..."` Collages**: Never splice two events together with `"Meanwhile..."`. Articulate the shared structural mechanism or clock-speed mismatch binding Fact A to Fact B (e.g., a 60-day bank-supervisory clock colliding with sub-hour DEX swap velocity, or an upstream zkVM forgery patch landing 48 hours before a downstream chain ships an in-Wasm verifier).
- **Inspectable Artifacts Across Every Track**: `builder` and `skeptic` guides must ship genuinely runnable code, CLI commands, or configs (never empty `[]` policy arrays or `// TODO` stubs; verify live `blocking.net` routes against `src/server/api.ts`). `beginner` guides and technical Deep Dive Reports must also include an annotated, non-executable inspectable contrast specimen (e.g., clean vs. poisoned `SKILL.md`, HTTP 402 wire headers, or vulnerable vs. selector-pinned Solidity contract) so abstract advice becomes concrete pattern recognition.
- **Verified Primary URLs Only**: Only hyperlink domains and canonical URLs directly verified during research. Never guess deep subpaths from memory; if a report sits behind a hub or paywall, link the verified canonical hub/domain and cite the exact report title + publication date in prose.
- **Monospace Restraint, Semantic Tagging & Timeless Glossary Leads**: Reserve inline backticks strictly for code identifiers, hex selectors/addresses, CLI flags, filenames, and MDX-hazard tokens—never wrap plain dollar amounts (`$10B+`), dates (`Dec 15, 2031`), bare version numbers (`v3.1.0`), percentages, or corporate names in backticks. Use `[[term-id|surface phrase]]` for inline glossary links, keep plain-JSX fields (`roastBody`, `caption`, `keyRisks`, `telemetry.sources`) free of raw Markdown, and write Glossary `plain_english` entries with a timeless mechanism definition in Sentence 1 before anchoring any dated example in Sentence 2.
- **Visual Handoff**: Do not describe literal scenes inside writing drafts; pass the Roast's core contradiction + 2–3 verified receipts to a dedicated `Creative Visual Director` running `blocking-cartoon-generation`.

## 3. Phase 3: Independent Adversarial Audit (`挑刺与辅证`)

Assign a strictly read-only independent reviewer who did **not** write the draft to stress-test four surfaces:
1. **Factual, Denominator & Cross-System Loop Audit**: Verify timestamps, entity roles, subset-vs-universe denominators, second-order math (YTM, daily throughput caps), and hidden dependency loops between protocols covered in the same batch.
2. **Code, SDK & Live-API Audit**: Verify every CLI flag order, JSON key path, Solidity pragma/interface balance, SDK parameter shape, algorithm edge case, and alignment with `src/server/api.ts`.
3. **Track Fidelity, Altitude & Curriculum Continuity Audit**: Verify `beginner` guides anchor every acronym/encoding (`Base64`, `RPC`, zero-gas `eth_call`) via plain-English intuition on first mention and include an inspectable specimen, confirm Reports deliver genuine monograph depth beyond their companion Brief, and verify Step `N-1` links forward to new Learn Step `N`.
4. **Cross-Manuscript Fact Broadcast**: Whenever an auditor corrects or deepens a shared metric, domain, or derived figure, propagate it into `fact-ledger.json` and patch **every** manuscript referencing that topic.

## 4. Phase 4: Length-Neutral Signal-to-Noise (SNR) Polish

Evaluate edits strictly on **insight per sentence**, never word count or reading-time caps:
- **Cut**: Throat-clearing openings, `"Meanwhile..."` filler transitions, monospace-as-emphasis backtick clutter, repeated summaries, and ungrounded hand-waves.
- **Keep & Deepen**: Algebraic/cryptographic collision witnesses, physical/economic derivations, inspectable contract/config contrasts, exact counter-evidence, and structural steelman trilemmas. Never shorten a deep monograph or forensic walkthrough merely to shrink its length.
