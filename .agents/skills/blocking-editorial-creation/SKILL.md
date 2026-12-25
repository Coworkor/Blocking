---
name: blocking-editorial-creation
description: >-
  Use when running Phase 1 3-member outline panels, locking Excellence Rubrics, drafting pure-flow manuscripts (reports, learn guides, briefs, roasts), or executing independent fact-checking, code/SDK verification, and length-neutral Signal-to-Noise density edits without mixing in Astro, JSX, CSS, or image prompt engineering. (For initial topic discovery, corpus gap checks, and deduplication, use `blocking-topic-scouting` + `editorial:inventory` first.)
---

# BLOCKING Editorial Creation (Pure-Flow Cognitive Track)

This track focuses 100% on **analytical rigor, causal mechanisms, empirical grounding, runnable engineering truth, and satirical precision**. Leave all `.mdx` imports, `<Term>` JSX, `catalog.ts`, CSS, and D1 SQL to `blocking-site-publishing` and `scripts/editorial/`.

Read [Excellence Rubrics & Few-Shot Meta-Prompts](./references/excellence-rubrics.md) before convening any panel, drafting prose, or running an audit.

## 1. Phase 1: Panel Debate, Shared Fact Ledger & Excellence Gate

Before drafting begins, convene a 3-role panel (`Technical Architect`, `Forensic Skeptic`, `Editorial Moderator`) and lock three artifacts:
1. **Shared Fact Ledger (`fact-ledger.json`)**: Record every shared metric, denominator, protocol chronology, and verified primary domain/URL so parallel directions never drift apart.
2. **Corpus Continuity & Internal Links (`editorial:inventory`)**: Run `pnpm run editorial:inventory -- --check "<topic>"` (or `--links`) before locking the outline so panelists explicitly differentiate from prior coverage, target the right Learn `stepOrder`, and embed verified internal link anchors.
3. **Structural Thesis Wedge**: Name the exact consensus misconception and the verifiable physical, cryptographic, or economic mechanism separating signal from narrative.
4. **Format Excellence Rubric**: Define falsifiable acceptance bars specific to the deliverable (see few-shot exemplars in `./references/excellence-rubrics.md`).

## 2. Phase 2: Pure-Flow Drafting (Principles Over Rigid Templates)

Draft continuously into `src/data/releases/<YYYY-MM-DD>/manuscripts/*.md`:
- **Denominator-First Writing**: Never print a floating percentage, TVL, TPS, or cost number without its baseline, sample scope, and `As-Of` date.
- **Executable Honesty (Builder / Skeptic Guides)**: Every code snippet, CLI command, or JSON config must be genuinely runnable—never leave empty policy arrays (`[]`) with `// TODO` comments, guessed CLI flags, or mismatched API arguments. If a guide targets a live `blocking.net` endpoint (e.g., `/api/mcp`), check `src/server/api.ts` and flag any required backend parity upgrade to the Coordinator.
- **Verified Primary URLs Only**: Only hyperlink domains and canonical URLs directly verified during research. Never guess deep subpaths from memory; if a report sits behind a hub or paywall, link the verified canonical hub/domain and cite the exact report title + publication date in prose.
- **Light Semantic Tagging & Verified Internal Links**: Use `[[term-id|surface phrase]]` for inline glossary links in Markdown sections, and link prior Reports/Learn guides/Signals/Briefs using exact canonical paths returned by `pnpm run editorial:inventory -- --check` or `--links` (`/reports/<slug>/`, `/learn/<slug>/`, `/signals/<slug>`, `/briefs/<slug>`). Never invent internal slugs from memory. Keep plain-JSX fields (`roastBody`, `caption`, `keyRisks`, `telemetry.sources`) free of raw Markdown backticks or `**bold**` markers.
- **Visual Handoff**: Do not describe literal scenes inside writing drafts; pass the Roast's core contradiction + 2–3 verified receipts to a dedicated `Creative Visual Director` running `blocking-cartoon-generation`.

## 3. Phase 3: Independent Adversarial Audit (`挑刺与辅证`)

Assign a strictly read-only independent reviewer who did **not** write the draft to stress-test four surfaces:
1. **Factual & Denominator Audit**: Verify timestamps, entity roles, protocol version evolutions, and subset-vs-universe denominators against primary sources.
2. **Code, SDK & Live-API Audit**: Verify every CLI flag order, JSON key path, SDK parameter shape, algorithm edge case (e.g., recursion depth, false clustering merges), and alignment with `src/server/api.ts`.
3. **Track Fidelity & Rubric Audit**: Verify Beginner guides explain every acronym inline in plain English, Builder guides ship real constraints, and Skeptic guides ship falsifiable tests.
4. **Cross-Manuscript Fact Broadcast**: Whenever an auditor corrects a shared metric, domain, or mechanism version, propagate that correction into `fact-ledger.json` and patch **every** manuscript referencing that topic.

## 4. Phase 4: Length-Neutral Signal-to-Noise (SNR) Polish

Evaluate edits strictly on **insight per sentence**, never word count or reading-time caps:
- **Cut**: Throat-clearing openings, repeated summaries, vague hype adjectives, ungrounded hand-waves.
- **Keep & Deepen**: Edge cases, physical/cryptographic derivations, failure modes, exact counter-evidence, and steelman trade-offs. Never shorten a deep monograph or forensic walkthrough merely to shrink its length.
