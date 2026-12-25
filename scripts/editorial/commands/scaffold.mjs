import path from 'node:path';
import { LEARN_DIR, RELEASES_DIR, REPORTS_DIR, TRACK_ORDER } from '../lib/config.mjs';
import { writeGuarded } from '../lib/fs-utils.mjs';

export function cmdScaffold(flags) {
  const kind = String(flags.kind || '');
  const date = String(flags.date || new Date().toISOString().slice(0, 10));
  const force = Boolean(flags.force);

  if (kind === 'fact-ledger') {
    const target = path.join(RELEASES_DIR, date, 'fact-ledger.json');
    const ledger = {
      releaseDate: date,
      asOfUtc: `${date}T00:00:00Z`,
      canonicalFacts: [
        {
          topic: 'example-topic',
          claim: 'Exact verified metric with explicit denominator and timeframe',
          denominator: 'Subset A of Universe B (Date)',
          verifiedUrls: ['https://example.org/primary-source'],
        },
      ],
      approvedGlossaryIds: [],
      bannedLegacyTokens: [],
      visualStyleSlots: {},
    };
    writeGuarded(target, JSON.stringify(ledger, null, 2) + '\n', force);
    return;
  }

  if (kind === 'release-shard') {
    const dirLetter = String(flags.direction || 'a').toLowerCase();
    const target = path.join(RELEASES_DIR, date, `direction-${dirLetter}.json`);
    const payload = {
      releaseDate: date,
      direction: dirLetter.toUpperCase(),
      roastSignals: [],
      researchBriefs: [],
      glossaryAdditions: [],
    };
    writeGuarded(target, JSON.stringify(payload, null, 2) + '\n', force);
    return;
  }

  if (kind === 'manuscript') {
    const dirLetter = String(flags.direction || 'a').toLowerCase();
    const topic = String(flags.topic || `Direction ${dirLetter.toUpperCase()} Topic`);
    const target = path.join(RELEASES_DIR, date, 'manuscripts', `direction-${dirLetter}.md`);
    const template = `# Direction ${dirLetter.toUpperCase()}: ${topic}
Release Date: ${date}

## 1. Excellence Rubric (Locked Before Drafting)
- Core Contrarian Thesis: <what consensus got wrong & why>
- Quantitative Anchor & Denominator Rules: <exact datasets, cutoffs, denominator definitions>
- Falsification / Stress-Test Standard: <what counter-evidence must be addressed>
- Practitioner / Capital Allocation Takeaway: <what reader can immediately audit or decide>
- Target Deliverables: <Report | Learn | Signal Roast | Briefs | Cartoon Concept>

## 2. Pure-Flow Narrative / Report Manuscript
<!-- Write purely for rigor, causality, and Signal-to-Noise Ratio. Mark desired glossary concepts as [[term-id|surface text]]. Do NOT add JSX imports or CSS layout rules here. -->

## 3. Signal Roast & Cartoon Visual Concept
- Headline:
- Verdict Stamp:
- X Heat Score (0-100):
- Editorial Caption (<= 140 chars, deadpan data kicker complementing in-image text):
- Cartoon Gag Concept (hand off to Creative Visual Director):
- Roast Narrative (plain prose, no raw markdown backticks/asterisks):

## 4. Research Brief(s)
- Query:
- Topic Tag:
- Verdict Badge:
- X Sentiment Score (0-100):
- Key Risks (3 plain-text bullets):
- Summary Markdown (4 sections + table + [[term-id|surface]] markers):
- Verified Sources (plain-text array):

## 5. Candidate Glossary Concepts
- term-id | Term Name | Category | Plain English | Cynic's Translation | related-ids
`;
    writeGuarded(target, template, force);
    return;
  }

  if (kind === 'report') {
    const slug = String(flags.slug || '').trim();
    const title = String(flags.title || 'Untitled Research Monograph').trim();
    const category = String(flags.category || 'Agent Infrastructure').trim();
    if (!slug) throw new Error('--slug is required for --kind report');
    const target = path.join(REPORTS_DIR, `${slug}.mdx`);
    const mdx = `---
title: ${JSON.stringify(title)}
subtitle: "Replace with crisp thesis summary"
category: ${JSON.stringify(category)}
readingTime: "10 min read"
publishedAt: ${JSON.stringify(date)}
keyTakeaways: ["Key takeaway 1","Key takeaway 2","Key takeaway 3"]
metrics: [{"label":"Metric 1","value":"0","delta":"Context"},{"label":"Metric 2","value":"0","delta":"Context"},{"label":"Metric 3","value":"0","delta":"Context"},{"label":"Metric 4","value":"0","delta":"Context"}]
---

import Term from "../../components/editorial/Term.astro";

## Executive Thesis
`;
    writeGuarded(target, mdx, force);
    return;
  }

  if (kind === 'learn') {
    const slug = String(flags.slug || '').trim();
    const track = String(flags.track || 'skeptic').trim();
    const step = Number(flags.step || 1);
    const title = String(flags.title || 'Untitled Guide').trim();
    if (!slug) throw new Error('--slug is required for --kind learn');
    if (!Object.hasOwn(TRACK_ORDER, track)) throw new Error(`Invalid --track: ${track}`);
    const target = path.join(LEARN_DIR, `${slug}.mdx`);
    const mdx = `---
title: ${JSON.stringify(title)}
track: ${JSON.stringify(track)}
stepOrder: ${step}
summary: "Concise operational summary"
duration: "8 min"
publishedAt: ${JSON.stringify(date)}
---

import Term from "../../components/editorial/Term.astro";

## Core Framework
`;
    writeGuarded(target, mdx, force);
    return;
  }

  if (kind === 'cartoon-prompt') {
    const slug = String(flags.slug || '').trim();
    if (!slug) throw new Error('--slug is required for --kind cartoon-prompt');
    const target = path.join(RELEASES_DIR, date, 'prompts', `${slug}.json`);
    const promptObj = {
      task_name: slug,
      intent_and_usage:
        '16:9 thumb-stopping viral social-media editorial satire visual for X, Telegram, and blocking.net landing an instant laugh in under 1.5 seconds.',
      visual_concept:
        'Assign a fresh, non-repeated high-impact aesthetic from fact-ledger.json visualStyleSlots. Build one tight foreground gag colliding absurdity with surgical verbatim text.',
      core_elements: [
        'Primary focal actor/scene with exaggerated expression or surreal contrast and crisp verbatim text: "<12-word viral punchline>"',
        'Contradictory secondary prop/UI tag bearing verbatim 1-3 word label: "<SHORT TAG>"',
      ],
      other_requirements: {
        style: 'Distinct saturated social-media art direction matching the assigned slot.',
        composition: '16:9 landscape medium-closeup framing (~75–85% foreground density, clean contrast and clear text zones legible at mobile width).',
        typography_and_lettering: 'High-contrast lettering integrated organically into the chosen medium.',
        text_accuracy: 'Render all double-quoted strings verbatim with exact spelling and zero stray gibberish.',
      },
    };
    writeGuarded(target, JSON.stringify(promptObj, null, 2) + '\n', force);
    return;
  }

  throw new Error(
    'Usage: editorial-cli.mjs scaffold --kind <fact-ledger|release-shard|manuscript|cartoon-prompt|report|learn> ...'
  );
}
