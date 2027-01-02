# BLOCKING Releases

Single chronological ledger of production releases on [blocking.net](https://blocking.net). Each entry records its immutable Git commit SHA, deployed Worker Version ID, rollback anchors, and diff summary computed directly from Git history.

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
