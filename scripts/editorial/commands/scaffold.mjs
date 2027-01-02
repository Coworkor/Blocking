import path from 'node:path';
import { BRIEFS_DIR, LEARN_DIR, REPORTS_DIR, ROASTS_DIR, TRACK_ORDER } from '../lib/config.mjs';
import { writeGuarded } from '../lib/fs-utils.mjs';

export function cmdScaffold(flags = {}) {
  const kind = String(flags.kind || '');
  const slug = String(flags.slug || '').trim();
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const force = Boolean(flags.force);

  if (kind === 'report') {
    const title = String(flags.title || 'Untitled Research Monograph').trim();
    const category = String(flags.category || 'Agent Infrastructure').trim();
    if (!slug) throw new Error('--slug is required for --kind report');
    const target = path.join(REPORTS_DIR, `${slug}.mdx`);
    const mdx = `---
title: ${JSON.stringify(title)}
subtitle: "Replace with crisp thesis summary"
category: ${JSON.stringify(category)}
readingTime: "10 min read"
publishedAt: ${JSON.stringify(today)}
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
publishedAt: ${JSON.stringify(today)}
---

import Term from "../../components/editorial/Term.astro";

## Core Framework
`;
    writeGuarded(target, mdx, force);
    return;
  }

  if (kind === 'roast') {
    if (!slug) throw new Error('--slug is required for --kind roast');
    const target = path.join(ROASTS_DIR, `${slug}.json`);
    const roastObj = {
      id: `roast_${slug.replace(/-/g, '_')}`,
      slug,
      title: String(flags.title || 'Replace with sharp satirical headline').trim(),
      kicker: String(flags.kicker || 'DAILY ROAST · AI × CRYPTO').trim(),
      roastBody: 'Plain prose narrative (zero markdown backticks, asterisks, or raw links).',
      verdictStamp: String(flags.verdict || 'HIGH HYPE / LOW PROOF').trim(),
      xHeatScore: Number(flags.heat ?? 88),
      caption: 'Concise <=140-char empirical kicker complementing the in-image gag.',
      cartoonPrompt: {
        task_name: slug,
        intent_and_usage:
          '16:9 thumb-stopping viral social-media editorial satire visual for X, Telegram, and blocking.net landing an instant laugh in under 1.5 seconds.',
        visual_concept:
          'Pick a distinct non-repeated art medium from recent inventory styles. Build one tight foreground gag fusing absurdity with surgical verbatim text.',
        core_elements: [
          'Primary focal actor/scene with exaggerated expression or contrast and verbatim text: "<SHORT PUNCHLINE>"',
          'Secondary prop/UI tag bearing verbatim 1-3 word label: "<SHORT TAG>"',
        ],
        other_requirements: {
          style: 'Distinct saturated social-media art direction avoiding recent styles.',
          composition: '16:9 tight framing (~80% foreground fill) legible at 350px mobile width.',
          typography_and_lettering: 'High-contrast lettering integrated naturally into the chosen medium.',
          text_accuracy: 'Render all double-quoted strings verbatim with exact spelling and zero stray gibberish.',
        },
      },
      mediaR2Key: `cartoons/${slug}.jpg`,
      mediaType: 'image/jpeg',
      sourceXUrls: [],
      status: 'published',
      publishedAt: nowIso,
    };
    writeGuarded(target, JSON.stringify(roastObj, null, 2) + '\n', force);
    return;
  }

  if (kind === 'brief') {
    if (!slug) throw new Error('--slug is required for --kind brief');
    const target = path.join(BRIEFS_DIR, `${slug}.json`);
    const briefObj = {
      id: `brief_${slug.replace(/-/g, '_')}`,
      slug,
      query: String(flags.title || 'Replace with forensic research brief title').trim(),
      topicTag: String(flags['topic-tag'] || 'AI INFRASTRUCTURE').trim(),
      verdictBadge: String(flags.verdict || 'MIXED EXECUTION').trim(),
      summaryMd: '## Executive Verdict\n\nReplace with grounded analysis.\n\n## What to Watch Next\n\n1. Catalyst 1.\n\n## Related on BLOCKING\n\n- [Report Title](/reports/example/)',
      xSentimentScore: Number(flags.sentiment ?? 50),
      keyRisks: ['Risk 1 (plain text, zero markdown).'],
      telemetry: {
        seeded: true,
        provider: 'blocking-editorial',
        fetchedAt: nowIso,
        sources: ['Primary source title and publication date'],
      },
      isPublic: true,
      authorUserId: 'max-block',
      createdAt: nowIso,
    };
    writeGuarded(target, JSON.stringify(briefObj, null, 2) + '\n', force);
    return;
  }

  throw new Error('Usage: editorial-cli.mjs scaffold --kind <report|learn|roast|brief> --slug <slug> [...]');
}
