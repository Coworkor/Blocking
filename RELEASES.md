# BLOCKING Releases

Single chronological ledger of production releases on [blocking.net](https://blocking.net). Each entry records its immutable Git commit SHA, deployed Worker Version ID, rollback anchors, and diff summary computed directly from Git history.

## Release release/2027-01-02.5

- **Release Kind:** `platform`
- **Baseline Ref:** `release/2027-01-02.4`
- **Released UTC:** 2027-01-02T18:28:23Z
- **Live Site:** https://blocking.net
- **Worker Version ID:** `72b0f78a-3fe2-47d5-a6fc-630553d27e11`
- **Git Commit:** `4927653`

### Corpus Totals

| Surface | Total |
| --- | ---: |
| Deep Dive Reports | 15 |
| Learn Hub Guides | 17 |
| Daily Roasts | 37 |
| Research Briefs | 39 |
| Glossary Terms | 98 |

### Changes Since Baseline

- **Platform files changed (23):** `src/components/agent-island/CompanionPanel.tsx`, `src/components/agent-island/CorpusSearchPanel.tsx`, `src/components/agent-island/DynamicIsland.tsx`, `src/components/agent-island/ResearchPanel.tsx`, `src/components/agent-island/RichMarkdown.tsx`, `src/components/agent-island/UnlockGateDialog.tsx`, `src/components/editorial/ProseTable.astro`, `src/components/editorial/SignalRadar.tsx`, …

### Verification & Live Receipts

- **Verification:** PASS (0 errors; verify:all + tsc + checks)
- **D1 (remote):** 37 roasts (37 captions, 37 sourced), 39 max-block briefs
- **R2 (remote):** 37 cartoon objects (0 missing, 0 orphans)
- **Live HTTP (https://blocking.net):** 16/16 probes passed

### Rollback Anchors & Runbook

- **Previous Worker Version ID:** `1be70cc9-cae0-4b49-b44c-4d34c594de72`
- **Pre-Deploy D1 Bookmark:** `000010e8-00000000-00005154-f3617d9d0c4bce92e03e466b61647d1c`
- **Anchor Captured UTC:** 2027-01-02T18:29:05Z

```bash
pnpm run editorial:rollback -- --tag release/2027-01-02.5
pnpm exec cf workers deployments create --script-name blocking-net --strategy percentage --versions '[{"version_id":"1be70cc9-cae0-4b49-b44c-4d34c594de72","percentage":100}]'
pnpm exec cf d1 time-travel restore fa55f3fc-7541-4b55-8ac2-181141886f28 --bookmark 000010e8-00000000-00005154-f3617d9d0c4bce92e03e466b61647d1c --dry-run
```

## Release release/2027-01-02.4

- **Release Kind:** `content+platform`
- **Baseline Ref:** `release/2027-01-02.3`
- **Released UTC:** 2027-01-02T17:33:20Z
- **Live Site:** https://blocking.net
- **Worker Version ID:** `1be70cc9-cae0-4b49-b44c-4d34c594de72`
- **Git Commit:** `f4e0c0a`

### Corpus Totals

| Surface | Total |
| --- | ---: |
| Deep Dive Reports | 15 |
| Learn Hub Guides | 17 |
| Daily Roasts | 37 |
| Research Briefs | 39 |
| Glossary Terms | 98 |

### Changes Since Baseline

- **[NEW Report]** [The Quantum Panic Tax: Bittensor's $38M Vendored RISC Zero Drain, Ethereum's EIP-8560 Slashing Pause & Zcash's In-Place Hinoki Upgrade](https://blocking.net/reports/quantum-panic-tax-vendored-zkvm-drains-and-slashing-pauses/)
- **[NEW Learn]** [Auditing Vendored ZK Verifiers, Autonomous Red-Team Scope & CI Signing Keys](https://blocking.net/learn/auditing-vendored-zk-verifiers-and-autonomous-ci-signing-keys/)
- **[Updated Learn]** [Auditing DePIN Host Security, Payout Hooks & Governance Kill-Switches](https://blocking.net/learn/auditing-depin-host-security-and-governance-kill-switches/)
- **[NEW Roast]** [Bittensor Shipped Post-Quantum Armor on a Vendored RISC Zero Copy—15 Days Past Patch Day, Classical Forgery Took 229,157 TAO](https://blocking.net/signals/bittensor-risc0-pq-migration-exploit-and-halt) — `INFRASTRUCTURE COPE`
- **[NEW Roast]** [Ethereum Flipped Off Attester Slashing Non-Retroactively Until Izar—While Zcash Benchmarked 68 KiB BLAKE2 Proofs (Plus a 15-Minute Ledger Tax)](https://blocking.net/signals/ethereum-eip8560-slashing-pause-vs-zcash-hinoki-pq) — `SHIPPING CODE`
- **[NEW Roast]** [Exchanges Get 18 Months to Delist Unlicensed Stablecoins—Wall Street Prime Brokers Just Got a 50x Haircut Wall Instead](https://blocking.net/signals/genius-act-jan18-perimeter-and-sec-50x-stablecoin-haircut) — `INFRASTRUCTURE COPE`
- **[NEW Roast]** [ProjectDiscovery Told Its Red-Team AI Swarm to Find Five Criticals—It Popped a Claude-Written Action, Leaked the Signing Key, and Shipped v10.5.6](https://blocking.net/signals/projectdiscovery-neo-ai-red-team-nuclei-supply-chain) — `HIGH HYPE / LOW PROOF`
- **[NEW Brief]** [Bittensor Dec 30 229,156.58 TAO Drain via Vendored RISC Zero <= 3.1.0 (GHSA-2hwm-f3w3-mqh4, GHSA-ch2h-hq7p-7w22), 11-Hour Chain Halt & Runtime 606/607 Cleanup](https://blocking.net/briefs/bittensor-risc0-pq-migration-exploit-and-halt) — `STRUCTURAL RISK`
- **[NEW Brief]** [Ethereum EIP-8560 Non-Retroactive Attester-Slashing Pause (Epoch 501,248, Jan 7, 2027; Top 7,464 Validators = 1/3 Stake) vs. Zcash NU9 Hinoki In-Place BLAKE2 68 KiB Upgrade & 15-Min Ledger Key Switch](https://blocking.net/briefs/ethereum-eip8560-slashing-pause-vs-zcash-hinoki-pq) — `PROCEED WITH GUARDRAILS`
- **[NEW Brief]** [GENIUS Act January 18, 2027 OCC/FDIC/Treasury Final Rules vs. SEC Release No. 34-107081 50x Broker-Dealer Proprietary Stablecoin Haircut Cliff (2% vs. 100%) & Rules 15c3-3/15c3-6/17a-3/4](https://blocking.net/briefs/genius-act-jan18-perimeter-and-sec-50x-stablecoin-haircut) — `MIXED EXECUTION`
- **[NEW Brief]** [ProjectDiscovery Jan 1, 2027 Internal AI Red-Team Scope Escape: Claude Code PR #18115 xargs Injection, Signed nuclei-templates v10.5.6, JS init Signing-Key Leak & interactsh-server Overwrite](https://blocking.net/briefs/projectdiscovery-neo-ai-red-team-nuclei-supply-chain) — `STRUCTURAL RISK`
- **[NEW Term]** [Vendored Verifier Patch Lag](https://blocking.net/glossary/#vendored-verifier-patch-lag) (`vendored-verifier-patch-lag`)
- **[NEW Term]** [Autonomous Red-Team Scope Escape](https://blocking.net/glossary/#autonomous-red-team-scope-escape) (`autonomous-red-team-scope-escape`)
- **[NEW Term]** [Attester Slashing Suspension](https://blocking.net/glossary/#attester-slashing-suspension) (`attester-slashing-suspension`)
- **[NEW Term]** [In-Place Hash-Based ZK Upgrade](https://blocking.net/glossary/#in-place-hash-based-zk-upgrade) (`in-place-hash-based-zk-upgrade`)
- **[NEW Term]** [Stablecoin Net-Capital Haircut Cliff](https://blocking.net/glossary/#stablecoin-net-capital-haircut-cliff) (`stablecoin-net-capital-haircut-cliff`)
- **Platform files changed (29):** `.github/workflows/ci.yml`, `cloudflare.config.ts`, `package.json`, `pnpm-lock.yaml`, `scripts/editorial/commands/preflight.mjs`, `scripts/editorial/lib/markdown-checks.mjs`, `scripts/editorial/lib/release-checks.mjs`, `scripts/editorial/verifiers/editorial-content.mjs`, …

### Verification & Live Receipts

- **Verification:** PASS (0 errors; verify:all + tsc + checks)
- **D1 (remote):** 37 roasts (37 captions, 37 sourced), 39 max-block briefs
- **R2 (remote):** 37 cartoon objects (0 missing, 0 orphans)
- **Live HTTP (https://blocking.net):** 22/22 probes passed

### Rollback Anchors & Runbook

- **Previous Worker Version ID:** `f2ee27c2-498d-482f-bcff-ad8b9bc77352`
- **Pre-Deploy D1 Bookmark:** `000010e1-00000000-00005154-8229e6e318c46ee176f6c1f4dbd6df05`
- **Anchor Captured UTC:** 2027-01-02T17:34:04Z

```bash
pnpm run editorial:rollback -- --tag release/2027-01-02.4
pnpm exec cf workers deployments create --script-name blocking-net --strategy percentage --versions '[{"version_id":"f2ee27c2-498d-482f-bcff-ad8b9bc77352","percentage":100}]'
pnpm exec cf d1 time-travel restore fa55f3fc-7541-4b55-8ac2-181141886f28 --bookmark 000010e1-00000000-00005154-8229e6e318c46ee176f6c1f4dbd6df05 --dry-run
```

## Release release/2027-01-02.3

- **Release Kind:** `content+platform`
- **Baseline Ref:** `release/2027-01-02.2`
- **Released UTC:** 2027-01-02T11:04:48Z
- **Live Site:** https://blocking.net
- **Worker Version ID:** `f2ee27c2-498d-482f-bcff-ad8b9bc77352`
- **Git Commit:** `60735c2`

### Corpus Totals

| Surface | Total |
| --- | ---: |
| Deep Dive Reports | 14 |
| Learn Hub Guides | 16 |
| Daily Roasts | 33 |
| Research Briefs | 35 |
| Glossary Terms | 93 |

### Changes Since Baseline

- **[NEW Report]** [The Porous Frontier Moat: SEC 8-K Model Exfiltration, $3M State Fines & Why 754B Loop Open Weights Routing Over Privacy Gateways Win](https://blocking.net/reports/frontier-ai-moat-leakage-loop-transformers-and-sovereign-nday-economics/)
- **[NEW Learn]** [How Opening a Code Folder in Unpatched AI Editors Runs Malware (Even in 'Restricted Mode')](https://blocking.net/learn/how-opening-a-code-folder-in-ai-editors-triggers-malware/)
- **[Updated Learn]** [How Malicious AI Agent Skills Hijack Wallets (And Why 'Safe' Badges Fail)](https://blocking.net/learn/how-ai-agent-skills-and-etherhiding-steal-wallets/)
- **[NEW Roast]** [Immutable DeFi Lending: Wait Eight Months for a $63M DAO Rescue to Clear Ethereum—While Arbitrum Stays in Court](https://blocking.net/signals/aave-kelp-bad-debt-clearance-and-defi-lending-tvl-split) — `HIGH HYPE / LOW PROOF`
- **[NEW Roast]** [Protocol Thermostats vs. Opt-In Parachutes: Bitcoin Resets Difficulty -5.94% (+6.3% Relief) While Solana Ships PQ Backup Keys—If Wallets Flip the Switch](https://blocking.net/signals/bitcoin-difficulty-thermostat-vs-solana-agave5-pq-backup-keys) — `SHIPPING CODE`
- **[NEW Roast]** [Your AI Code Editor Ships 'Autonomous Agentic Coding'—On a VS Code Fork 40 Versions Behind Where Opening a Folder Runs Malware](https://blocking.net/signals/cve-2026-70094-ai-ide-fork-lag-and-folder-open-rce) — `INFRASTRUCTURE COPE`
- **[NEW Roast]** [Frontier AI Moat Check: Gemini 4 Code Exfiltrated via One Employee Credential, NY Caps Fines at <0.2%, and 754B GLM-5.4 Goes Uncensored on Day Zero](https://blocking.net/signals/gemini4-8k-exfiltration-state-ai-laws-vs-glm54-abliteration) — `INFRASTRUCTURE COPE`
- **[NEW Brief]** [Aave DAO Clears 52,964 WETH (~$83.72M) Ethereum Kelp Bad Debt via AIP-565 (Up to 39,639 ETH), Leaves 29,835 WETH on Arbitrum in Court, & Cuts LINK Headroom 87% vs. Morpho +44%](https://blocking.net/briefs/aave-kelp-bad-debt-clearance-and-defi-lending-tvl-split) — `MIXED EXECUTION`
- **[NEW Brief]** [Bitcoin's Automatic Difficulty Reset (-5.94% to 126.67T = +6.3% Mechanical Relief Inside a +14.8% Price-Aided Bounce) vs. Solana Agave 5.0 (99.5% Stake Readiness) & March 31, 2027 Opt-In PQ Backup](https://blocking.net/briefs/bitcoin-difficulty-thermostat-vs-solana-agave5-pq-backup-keys) — `PROCEED WITH GUARDRAILS`
- **[NEW Brief]** [CVE-2026-70094 Zero-Click Folder-Open RCE Across VS Code-Based AI IDEs (Grok Build, Google Antigravity, Positron) & Unpatched Open-Source Forks (VSCodium v1.143.17232, OpenVSCode Server)](https://blocking.net/briefs/cve-2026-70094-ai-ide-fork-lag-and-folder-open-rce) — `STRUCTURAL RISK`
- **[NEW Brief]** [Alphabet SEC Form 8-K (Item 1.05 Gemini 4 Testing Breach) & Jan 1 State AI Laws (NY RAISE Act vs. CA AB 853/SB 1000) vs. Z.ai GLM-5.4 754B Loop Open Weights & CaravanCrawler 16-Hour N-Day Sweep](https://blocking.net/briefs/gemini4-8k-exfiltration-state-ai-laws-vs-glm54-abliteration) — `MIXED EXECUTION`
- **[NEW Term]** [Loop-Transformer KV Reuse](https://blocking.net/glossary/#loop-transformer-kv-reuse) (`loop-transformer-kv-reuse`)
- **[NEW Term]** [Selective-Refusal Pivot](https://blocking.net/glossary/#selective-refusal-pivot) (`selective-refusal-pivot`)
- **[NEW Term]** [Workspace-Trust Fork Lag](https://blocking.net/glossary/#workspace-trust-fork-lag) (`workspace-trust-fork-lag`)
- **[NEW Term]** [Discretionary Bad-Debt Backstop](https://blocking.net/glossary/#discretionary-bad-debt-backstop) (`discretionary-bad-debt-backstop`)
- **[NEW Term]** [Opt-In PQ Backup Registry](https://blocking.net/glossary/#opt-in-pq-backup-registry) (`opt-in-pq-backup-registry`)
- **Platform files changed (10):** `src/layouts/BaseLayout.astro`, `src/lib/roast-caption.ts`, `src/pages/about.astro`, `src/pages/briefs/[slug].astro`, `src/pages/briefs/index.astro`, `src/pages/learn/[slug].astro`, `src/pages/reports/[slug].astro`, `src/pages/signals/[slug].astro`, …

### Verification & Live Receipts

- **Verification:** PASS (0 errors; verify:all + tsc + checks)
- **D1 (remote):** 33 roasts (33 captions, 33 sourced), 35 max-block briefs
- **R2 (remote):** 33 cartoon objects (0 missing, 0 orphans)
- **Live HTTP (https://blocking.net):** 21/21 probes passed

### Rollback Anchors & Runbook

- **Previous Worker Version ID:** `8b46d5ce-aa7e-4323-bd33-c65e1b5c2a98`
- **Pre-Deploy D1 Bookmark:** `0000108f-00000000-00005154-0ad94b512230b0312b5a45c7267c81db`
- **Anchor Captured UTC:** 2027-01-02T11:05:47Z

```bash
pnpm run editorial:rollback -- --tag release/2027-01-02.3
pnpm exec cf workers deployments create --script-name blocking-net --strategy percentage --versions '[{"version_id":"8b46d5ce-aa7e-4323-bd33-c65e1b5c2a98","percentage":100}]'
pnpm exec cf d1 time-travel restore fa55f3fc-7541-4b55-8ac2-181141886f28 --bookmark 0000108f-00000000-00005154-0ad94b512230b0312b5a45c7267c81db --dry-run
```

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
