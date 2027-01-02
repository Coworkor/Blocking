export interface ReportCatalogItem {
  slug: string;
  title: string;
  category: string;
  readingTime: string;
  publishedAt: string;
  url: string;
}

export interface LearnCatalogItem {
  slug: string;
  track: 'beginner' | 'builder' | 'skeptic';
  stepOrder: number;
  title: string;
  url: string;
  publishedAt?: string;
}

export const REPORT_CATALOG: readonly ReportCatalogItem[] = [
  {
    slug: 'frontier-ai-moat-leakage-loop-transformers-and-sovereign-nday-economics',
    title: 'The Porous Frontier Moat: SEC 8-K Model Exfiltration, $3M State Fines & Why 754B Loop Open Weights Routing Over Privacy Gateways Win',
    category: 'Market Structure',
    readingTime: '20 min read',
    publishedAt: '2027-01-02',
    url: 'https://blocking.net/reports/frontier-ai-moat-leakage-loop-transformers-and-sovereign-nday-economics/',
  },
  {
    slug: 'quantum-panic-tax-vendored-zkvm-drains-and-slashing-pauses',
    title: "The Quantum Panic Tax: Bittensor's $38M Vendored RISC Zero Drain, Ethereum's EIP-8560 Slashing Pause & Zcash's In-Place Hinoki Upgrade",
    category: 'Post-Quantum Security',
    readingTime: '23 min read',
    publishedAt: '2027-01-02',
    url: 'https://blocking.net/reports/quantum-panic-tax-vendored-zkvm-drains-and-slashing-pauses/',
  },
  {
    slug: 'january-1-custodial-tax-chokepoints-and-solver-settlement-risks',
    title: "The January 1 Settlement Split: 24% Custodial Gross-Proceeds Traps, CARF Freezes & Relay's 67-Chain Solver Halt",
    category: 'On-Chain Rails',
    readingTime: '14 min read',
    publishedAt: '2027-01-01',
    url: 'https://blocking.net/reports/january-1-custodial-tax-chokepoints-and-solver-settlement-risks/',
  },
  {
    slug: 'zkvm-soundness-grace-periods-and-ceremony-theater',
    title: '8 Bugs in 35 Days: Why Production zkVMs Fail at Upgrade Routers and Single-Party Ceremonies',
    category: 'Zero-Knowledge',
    readingTime: '17 min read',
    publishedAt: '2026-12-28',
    url: 'https://blocking.net/reports/zkvm-soundness-grace-periods-and-ceremony-theater/',
  },
  {
    slug: 'ai-authored-cryptography-lean4-illusions-and-pqc-reality',
    title: 'AI-Authored Cryptography, Lean 4 Illusions & Real PQC Plumbing',
    category: 'Post-Quantum Security',
    readingTime: '17 min read',
    publishedAt: '2026-12-25',
    url: 'https://blocking.net/reports/ai-authored-cryptography-lean4-illusions-and-pqc-reality/',
  },
  {
    slug: 'ethbench-and-autonomous-protocol-engineering-limits',
    title: 'EthBench & The Ceiling of Autonomous Protocol Engineering',
    category: 'AI Agents',
    readingTime: '12 min read',
    publishedAt: '2026-12-25',
    url: 'https://blocking.net/reports/ethbench-and-autonomous-protocol-engineering-limits/',
  },
  {
    slug: 'post-quantum-cryptography-reality-check',
    title: 'Post-Quantum Panic vs. Lattice Math Reality',
    category: 'Post-Quantum Security',
    readingTime: '12 min read',
    publishedAt: '2026-12-22',
    url: 'https://blocking.net/reports/post-quantum-cryptography-reality-check/',
  },
  {
    slug: 'depin-power-delivery-and-compute-credit',
    title: 'DePIN Power Delivery, GPU Credit & Burn-Mint Reality: Physical & Capital Bottlenecks',
    category: 'DePIN & Compute',
    readingTime: '10 min read',
    publishedAt: '2026-12-22',
    url: 'https://blocking.net/reports/depin-power-delivery-and-compute-credit/',
  },
  {
    slug: 'on-chain-ai-agent-stack',
    title: 'The On-Chain AI Agent Stack: EIP-7702, ERC-7579 & Blast-Radius Engineering',
    category: 'AI Agents',
    readingTime: '9 min read',
    publishedAt: '2026-12-22',
    url: 'https://blocking.net/reports/on-chain-ai-agent-stack/',
  },
  {
    slug: 'ai-agent-tokenomics-and-value-capture',
    title: 'AI Agent Tokenomics & Value Capture: dTAO Flows, Subnet Revenue & Wrapper Collapses',
    category: 'Market Structure',
    readingTime: '9 min read',
    publishedAt: '2026-12-22',
    url: 'https://blocking.net/reports/ai-agent-tokenomics-and-value-capture/',
  },
  {
    slug: 'decentralized-compute-unit-economics',
    title: 'Decentralized Compute vs. Hyperscalers: Unit Economics & Interconnect Reality',
    category: 'DePIN & Compute',
    readingTime: '9 min read',
    publishedAt: '2026-12-22',
    url: 'https://blocking.net/reports/decentralized-compute-unit-economics/',
  },
  {
    slug: 'intent-solvers-and-mev-for-autonomous-agents',
    title: 'Intent Solvers, ERC-7683 & MEV Protection for Autonomous Agents',
    category: 'On-Chain Rails',
    readingTime: '8 min read',
    publishedAt: '2026-12-22',
    url: 'https://blocking.net/reports/intent-solvers-and-mev-for-autonomous-agents/',
  },
  {
    slug: 'verifiable-inference-zkml-vs-tee',
    title: 'Verifiable Inference: Confidential GPUs, Commit-and-Prove ZK-ML & Optimistic ML',
    category: 'Zero-Knowledge',
    readingTime: '8 min read',
    publishedAt: '2026-12-22',
    url: 'https://blocking.net/reports/verifiable-inference-zkml-vs-tee/',
  },
  {
    slug: 'http-402-machine-commerce',
    title: 'HTTP 402 & Machine Commerce: x402, AP2, MPP & The Organic Usage Filter',
    category: 'On-Chain Rails',
    readingTime: '8 min read',
    publishedAt: '2026-12-22',
    url: 'https://blocking.net/reports/http-402-machine-commerce/',
  },
  {
    slug: 'closed-frontier-cartels-and-verifiable-ai-escape-hatches',
    title: 'Closed Frontier Cartels, Silent Downgrades & Verifiable AI Escape Hatches',
    category: 'Market Structure',
    readingTime: '17 min read',
    publishedAt: '2026-12-22',
    url: 'https://blocking.net/reports/closed-frontier-cartels-and-verifiable-ai-escape-hatches/',
  },
];

export const LEARN_CATALOG: readonly LearnCatalogItem[] = [
  { slug: 'why-ai-agents-need-programmable-money', track: 'beginner', stepOrder: 1, title: 'Why AI Agents Need Programmable Digital Money', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/why-ai-agents-need-programmable-money/' },
  { slug: 'wallets-keys-and-proofs-explained', track: 'beginner', stepOrder: 2, title: 'Wallets, Keys, and Proofs Explained Without Equations', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/wallets-keys-and-proofs-explained/' },
  { slug: 'how-http-402-powers-the-machine-economy', track: 'beginner', stepOrder: 3, title: 'How HTTP 402 & x402 Power the Machine Economy', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/how-http-402-powers-the-machine-economy/' },
  { slug: 'how-ai-agent-skills-and-etherhiding-steal-wallets', track: 'beginner', stepOrder: 4, title: "How Malicious AI Agent Skills Hijack Wallets (And Why 'Safe' Badges Fail)", publishedAt: '2026-12-28', url: 'https://blocking.net/learn/how-ai-agent-skills-and-etherhiding-steal-wallets/' },
  { slug: 'how-opening-a-code-folder-in-ai-editors-triggers-malware', track: 'beginner', stepOrder: 5, title: "How Opening a Code Folder in Unpatched AI Editors Runs Malware (Even in 'Restricted Mode')", publishedAt: '2027-01-02', url: 'https://blocking.net/learn/how-opening-a-code-folder-in-ai-editors-triggers-malware/' },
  { slug: 'architecting-guardrailed-agent-wallets', track: 'builder', stepOrder: 1, title: 'Architecting Guardrailed Agent Wallets with EIP-7702 & ERC-7579', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/architecting-guardrailed-agent-wallets/' },
  { slug: 'choosing-verifiable-ai-rails-in-production', track: 'builder', stepOrder: 2, title: 'Choosing Verifiable AI Rails in Production: TEEs, FlashProve, EZKL & opML', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/choosing-verifiable-ai-rails-in-production/' },
  { slug: 'connecting-agents-to-on-chain-data-with-mcp', track: 'builder', stepOrder: 3, title: 'Connecting Agents to On-Chain Telemetry with Stateless MCP (2026-07-28)', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/connecting-agents-to-on-chain-data-with-mcp/' },
  { slug: 'containing-multi-agent-goal-drift-and-kill-switches', track: 'builder', stepOrder: 4, title: 'Containing Multi-Agent Goal Drift: Sandbox Guards, Dual-Sign Monitors & On-Chain Kill-Switches', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/containing-multi-agent-goal-drift-and-kill-switches/' },
  { slug: 'architecting-erc-8183-agentic-commerce-escrows', track: 'builder', stepOrder: 5, title: 'Architecting ERC-8183 Agentic Commerce Escrows & Multi-Model Evaluators', publishedAt: '2026-12-25', url: 'https://blocking.net/learn/architecting-erc-8183-agentic-commerce-escrows/' },
  { slug: 'hardening-mcp-tool-servers-and-cloud-agent-sandboxes', track: 'builder', stepOrder: 6, title: 'Hardening MCP Tool Servers & Cloud Agent Sandboxes: Loopback Guards, Realpath Symlink Locks & The 7-Day Git Log Blind Spot', publishedAt: '2027-01-01', url: 'https://blocking.net/learn/hardening-mcp-tool-servers-and-cloud-agent-sandboxes/' },
  { slug: 'forensic-checklist-for-ai-token-pitches', track: 'skeptic', stepOrder: 1, title: "The Skeptic's Forensic Checklist for AI Token Pitches", publishedAt: '2026-12-22', url: 'https://blocking.net/learn/forensic-checklist-for-ai-token-pitches/' },
  { slug: 'separating-depin-demand-from-token-subsidies', track: 'skeptic', stepOrder: 2, title: 'Separating DePIN Compute Demand From Token Subsidies', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/separating-depin-demand-from-token-subsidies/' },
  { slug: 'auditing-ai-agent-repos-and-on-chain-treasuries', track: 'skeptic', stepOrder: 3, title: 'Auditing AI Agent Repos, Cloud Illusions & On-Chain Treasuries', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/auditing-ai-agent-repos-and-on-chain-treasuries/' },
  { slug: 'auditing-on-chain-agent-registries', track: 'skeptic', stepOrder: 4, title: 'Auditing On-Chain Agent Registries, Sybil Clusters & Payment Claims', publishedAt: '2026-12-22', url: 'https://blocking.net/learn/auditing-on-chain-agent-registries/' },
  { slug: 'auditing-depin-host-security-and-governance-kill-switches', track: 'skeptic', stepOrder: 5, title: 'Auditing DePIN Host Security, Payout Hooks & Governance Kill-Switches', publishedAt: '2026-12-25', url: 'https://blocking.net/learn/auditing-depin-host-security-and-governance-kill-switches/' },
  { slug: 'auditing-vendored-zk-verifiers-and-autonomous-ci-signing-keys', track: 'skeptic', stepOrder: 6, title: 'Auditing Vendored ZK Verifiers, Autonomous Red-Team Scope & CI Signing Keys', publishedAt: '2027-01-02', url: 'https://blocking.net/learn/auditing-vendored-zk-verifiers-and-autonomous-ci-signing-keys/' },
];
