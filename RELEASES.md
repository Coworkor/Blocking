# BLOCKING Releases

Single chronological ledger of production releases on [blocking.net](https://blocking.net). Each entry records its immutable Git commit SHA, deployed Worker Version ID, rollback anchors, and diff summary computed directly from Git history.

## Release release/2027-01-02.2

- **Release Kind:** `content+platform`
- **Baseline Ref:** `release/2027-01-02`
- **Released UTC:** 2027-01-02T07:49:10Z
- **Live Site:** https://blocking.net
- **Worker Version ID:** `8b46d5ce-aa7e-4323-bd33-c65e1b5c2a98`
- **Git Commit:** `785fc54`

### Corpus Totals

| Surface | Total |
| --- | ---: |
| Deep Dive Reports | 13 |
| Learn Hub Guides | 15 |
| Daily Roasts | 29 |
| Research Briefs | 31 |
| Glossary Terms | 88 |

### Changes Since Baseline

- **[Updated Report]** [AI Agent Tokenomics & Value Capture: dTAO Flows, Subnet Revenue & Wrapper Collapses](https://blocking.net/reports/ai-agent-tokenomics-and-value-capture/)
- **[Updated Report]** [AI-Authored Cryptography, Lean 4 Illusions & Real PQC Plumbing](https://blocking.net/reports/ai-authored-cryptography-lean4-illusions-and-pqc-reality/)
- **[Updated Report]** [Closed Frontier Cartels, Silent Downgrades & Verifiable AI Escape Hatches](https://blocking.net/reports/closed-frontier-cartels-and-verifiable-ai-escape-hatches/)
- **[Updated Report]** [DePIN Power Delivery, GPU Credit & Burn-Mint Reality: Physical & Capital Bottlenecks](https://blocking.net/reports/depin-power-delivery-and-compute-credit/)
- **[Updated Report]** [EthBench & The Ceiling of Autonomous Protocol Engineering](https://blocking.net/reports/ethbench-and-autonomous-protocol-engineering-limits/)
- **[Updated Learn]** [Auditing DePIN Host Security, Payout Hooks & Governance Kill-Switches](https://blocking.net/learn/auditing-depin-host-security-and-governance-kill-switches/)
- **[Updated Learn]** [Containing Multi-Agent Goal Drift: Sandbox Guards, Dual-Sign Monitors & On-Chain Kill-Switches](https://blocking.net/learn/containing-multi-agent-goal-drift-and-kill-switches/)
- **[Updated Learn]** [The Skeptic's Forensic Checklist for AI Token Pitches](https://blocking.net/learn/forensic-checklist-for-ai-token-pitches/)
- **[Updated Brief]** [Anthropic 222 Claude-Authored Crypto Notes & Lean 4 Specification Gaps vs. METR Internal Agent Audit and Live PQC Plumbing](https://blocking.net/briefs/anthropic-crypto-notes-lean4-vs-metr-internal-control-gaps)
- **[Updated Brief]** [Scroll DAO Dec 24 Governance Pivot From Public zkEVM Layer 2 to a Permissioned Private AI Network (Compass, Compass API, CENO)](https://blocking.net/briefs/scroll-dao-permissioned-private-ai-pivot)
- **[Updated Brief]** [U.S. TRACE Act (H.R. 11301) Open-Weight Model ID Checks vs. Uncensored AI Apps & The Stablecoin Freeze Paradox](https://blocking.net/briefs/trace-act-hr11301-open-weight-kyc-and-uncensored-ai-payments)
- **Platform files changed (2):** `scripts/editorial/lib/markdown-checks.mjs`, `scripts/editorial/lib/release-notes.mjs`

### Verification & Live Receipts

- **Verification:** PASS (0 errors; verify:all + tsc + checks)
- **D1 (remote):** 29 roasts (29 captions, 29 sourced), 31 max-block briefs
- **R2 (remote):** 29 cartoon objects (0 missing, 0 orphans)
- **Live HTTP (https://blocking.net):** 30/30 probes passed

### Rollback Anchors & Runbook

- **Previous Worker Version ID:** `72f20d36-7114-4a3e-b9fa-4db6bf5d5047`
- **Pre-Deploy D1 Bookmark:** `00001065-00000000-00005154-986bd89507b62da3237c744e7ab2014b`
- **Anchor Captured UTC:** 2027-01-02T07:49:55Z

```bash
pnpm run editorial:rollback -- --tag release/2027-01-02.2
pnpm exec cf workers deployments create --script-name blocking-net --strategy percentage --versions '[{"version_id":"72f20d36-7114-4a3e-b9fa-4db6bf5d5047","percentage":100}]'
pnpm exec cf d1 time-travel restore fa55f3fc-7541-4b55-8ac2-181141886f28 --bookmark 00001065-00000000-00005154-986bd89507b62da3237c744e7ab2014b --dry-run
```

## Release release/2027-01-02

- **Release Kind:** `baseline`
- **Baseline Ref:** `none`
- **Released UTC:** 2027-01-02T07:28:45Z
- **Live Site:** https://blocking.net
- **Worker Version ID:** `72f20d36-7114-4a3e-b9fa-4db6bf5d5047`
- **Git Commit:** `16443c3`

### Corpus Totals

| Surface | Total |
| --- | ---: |
| Deep Dive Reports | 13 |
| Learn Hub Guides | 15 |
| Daily Roasts | 29 |
| Research Briefs | 31 |
| Glossary Terms | 88 |

### Verification & Live Receipts

- **Verification:** PASS (0 errors; verify:all + tsc + checks)
- **D1 (remote):** 29 roasts (29 captions, 29 sourced), 31 max-block briefs
- **R2 (remote):** 29 cartoon objects (0 missing, 0 orphans)
- **Live HTTP (https://blocking.net):** 15/15 probes passed

### Rollback Anchors & Runbook

- **Previous Worker Version ID:** `21514c15-a055-4162-875f-a2e7754ea0f7`
- **Pre-Deploy D1 Bookmark:** `00001061-00000000-00005154-85b36ce473c47e73174b7617bf5df188`
- **Anchor Captured UTC:** 2027-01-02T07:29:30Z

```bash
pnpm run editorial:rollback -- --tag release/2027-01-02
pnpm exec cf workers deployments create --script-name blocking-net --strategy percentage --versions '[{"version_id":"21514c15-a055-4162-875f-a2e7754ea0f7","percentage":100}]'
pnpm exec cf d1 time-travel restore fa55f3fc-7541-4b55-8ac2-181141886f28 --bookmark 00001061-00000000-00005154-85b36ce473c47e73174b7617bf5df188 --dry-run
```

## Release release/2027-01-01

- **Release Kind:** `content`
- **Baseline Ref:** `release/2026-12-28`
- **Released UTC:** 2027-01-01T18:00:31Z
- **Live Site:** https://blocking.net
- **Worker Version ID:** `21514c15-a055-4162-875f-a2e7754ea0f7`
- **Git Commit:** `7a8fcd7`

### Corpus Totals

| Surface | Total |
| --- | ---: |
| Deep Dive Reports | 13 |
| Learn Hub Guides | 15 |
| Daily Roasts | 29 |
| Research Briefs | 31 |
| Glossary Terms | 88 |

### Highlights

- Report: [The January 1 Settlement Split: 24% Custodial Gross-Proceeds Traps, CARF Freezes & Relay's 67-Chain Solver Halt](https://blocking.net/reports/january-1-custodial-tax-chokepoints-and-solver-settlement-risks/)
- Learn (`builder` #6): [Hardening MCP Tool Servers & Cloud Agent Sandboxes](https://blocking.net/learn/hardening-mcp-tool-servers-and-cloud-agent-sandboxes/)
- +4 Daily Roasts, +4 Research Briefs, +5 Glossary Terms

### Rollback Anchors & Runbook

- **Previous Worker Version ID:** `339a7999-8e8e-4bef-bc82-ac67b593ab3b`
- **Anchor Captured UTC:** 2027-01-01T18:00:31Z

```bash
# Preview rollback (dry-run; append --force to execute):
pnpm run editorial:rollback -- --tag release/2027-01-01
pnpm exec cf workers deployments create --script-name blocking-net --strategy percentage --versions '[{"version_id":"339a7999-8e8e-4bef-bc82-ac67b593ab3b","percentage":100}]'
```

## Release release/2026-12-28

- **Release Kind:** `content`
- **Baseline Ref:** `none`
- **Released UTC:** 2027-01-01T12:20:06Z
- **Live Site:** https://blocking.net
- **Worker Version ID:** `339a7999-8e8e-4bef-bc82-ac67b593ab3b`
- **Git Commit:** `82efe4d`

### Corpus Totals

| Surface | Total |
| --- | ---: |
| Deep Dive Reports | 12 |
| Learn Hub Guides | 14 |
| Daily Roasts | 25 |
| Research Briefs | 27 |
| Glossary Terms | 83 |

### Highlights

- Report: [8 Bugs in 35 Days: Why Production zkVMs Fail at Upgrade Routers and Single-Party Ceremonies](https://blocking.net/reports/zkvm-soundness-grace-periods-and-ceremony-theater/)
- Learn (`beginner` #4): [How Malicious AI Agent Skills Hijack Wallets (And Why 'Safe' Badges Fail)](https://blocking.net/learn/how-ai-agent-skills-and-etherhiding-steal-wallets/)
- +4 Daily Roasts, +4 Research Briefs, +5 Glossary Terms
