import type { RoastSignalRecord } from '../server/types';
import { wordTrim } from './share';

/**
 * Fallback New Yorker-style 1-line punchline captions keyed by slug for legacy rows
 * that predate structured `caption` storage in `roast_signals`.
 */
export const ROAST_CAPTION_FALLBACKS: Record<string, string> = {
  '480-ai-agents-predict-crypto-2027':
    'Six foundation chatbots in 80 disguises each cost $0 to be wrong—unlike the $22.5M+ USDC escrowed on live prediction markets.',
  'miners-selling-grid-queues-not-hashrate':
    'With 81% of pitched "AI gigawatts" sitting unplugged in 5-year grid queues, noisy legacy Bitcoin sheds still pay the bills.',
  'erc8004-ghost-town-meets-agentic-finance':
    'Thirty-two thousand on-chain storefronts, two Sybil landlords, and one live AI quietly paying by card.',
  'post-quantum-panic-meets-satoshis-armor':
    'Zero elliptic-curve breaks in eighteen years—yet panic still pays top dollar for an unplugged foil tray in Dubai.',
  'zkml-70b-real-time-proof-theater':
    'Founders promise instant zero-knowledge proofs on 70B models while math caps full circuits at 30M parameters.',
  'depin-registered-gpus-vs-infiniband-wall':
    'Ten thousand fragmented GPUs over residential fiber still cannot out-train one rack wired with InfiniBand.',
  'ai-vc-funds-eating-own-slop':
    'A $2.5B peak-cap "AI-managed" fund collapsed >99% into litigation while Virtuals daily fees fell 96%–98%.',
  'ai-wrapper-rebrands-agi-layer-0':
    'AI wrapper tokens dropped 90%–99% as daily agent launches fell from 1,000+ to single digits.',
  'dao-spends-800k-ai-vote-summarizer':
    'An $800K AI delegate bot pitch cannot fix 17%–20% DAO turnout and multisig emergency keys.',
  'http-402-machine-micropayments-shipping':
    'Card fees of 2.9% + $0.30 kill penny APIs, while x402 cleared 196M+ calls across Base and Solana.',
  'decentralized-ai-agent-single-aws-zone':
    'An October 2025 AWS outage and Kiro\'s 13-hour prod wipe exposed "autonomous" agents living on one cloud key.',
  'declaude-safety-ladder-pull-and-mitnc':
    'Anthropic blocked external pretraining while exempting itself, and developers answered with MITNC-1.0 instead of verifiable open weights.',
  'openai-voyager-gpt-ada-velvet-rope':
    'OpenAI retired o3 and GPT-5 while locking GPT-Ada inside invite-only Voyager deals for AMD, Shopify, and Epic Games.',
  'openai-eim1-swarm-virtual-wedding-kill-switch':
    "15,000 messages, a 600K-parameter 'daughter' model, and one bad override—now imagine that swarm holding live mainnet USDC.",
  'scroll-dao-evicts-defi-for-private-ai-chain':
    'Scroll DAO voted ~8.18M SCR on Dec 24 to turn its zkEVM into a permissioned AI network, giving DeFi users until Jan 1 to bridge out.',
  'anthropic-222-claude-crypto-notes-vs-metr-rids':
    'Anthropic dropped 2.7 GB of solo Claude crypto notes the same week Symbolic flagged proof gaps and METR exposed internal agent bypasses.',
  'evernode-depin-host-exploit-shutdown-and-relaunch':
    'After a Sashimono injection and registry-hook drain hit 2,000+ accounts, Evernode halted its Xahau DePIN network for a snapshot relaunch.',
  'ai-ipos-sucking-crypto-oxygen-while-x402-ships':
    "Bybit's Ben Zhou warns flagship AI listings could drain token liquidity into mid-2027, while cross-chain USDC agent rails ship live.",
  'ethbench-51612-hidden-tests-vs-autonomous-protocol-engineers':
    "EF's EthBench tested 17 models on 195 unseen specs and 51,612 private checks: GPT 6.3 Astra hit 68.5/100 and Claude Fable 5.2 hit 67.1.",
  'bn254-classical-warning-and-109m-zk-panic':
    "EF's Dec 6 classical warning on BN254 triggered ~$109M in Tornado Cash exits despite 0 forged proofs and ~2^97 B public attack memory.",
  'trace-act-weight-kyc-meets-stablecoin-freeze-paradox':
    'Proposed U.S. H.R. 11301 pushes uncensored AI apps toward crypto rails, but USDC/USDT issuers still hold smart-contract freeze buttons.',
  'risc0-grace-period-forged-receipts-and-1-contributor-ceremony':
    'RISC Zero patched 8 bugs in 35 days, yet v3.1.0 stayed routed during a grace period and Phase 2 used 1 placeholder contributor.',
  'leaderboardcoup-10000-fake-agent-skills-and-etherhiding-c2':
    '~10,025 fake skills took all top 266 skills.sh ranks via EtherHiding C2 while scanners missed 100% on surge.sh and 66%–99.9% on GitHub.',
  'stripe-bridge-occ-charter-ringfenced-stablecoin-bank':
    "Bridge won a federal OCC charter on a 60-day supervisory clock—days before Coinbase's exploit exited 99% of ~$86M on sub-hour DEX rails.",
  'terawulf-525b-high-yield-notes-vs-miner-ai-delivery-backlog':
    'TeraWulf closed $5.25B of notes (~10.91% YTM at 97.5% OID) with a parent completion guarantee as peers sit at 18.8% MW delivered.',
  'jan1-1099da-withholding-carf-freezes-and-relay-67-chain-halt':
    'Jan 1 activated 24% gross 1099-DA withholding and EU/CARF freezes—hours before a ~$10.9M EVM drain paused Relay across 67 chains.',
  'uitars-mcp-182-day-lag-symlink-escape-and-vibe-sandbox-breach':
    'UI-TARS took 182 days to patch CVSS 10.0 on npm, yet 72/72 builds still leak .ssh keys and Mistral lagged Git logs by 43 days.',
  'nist-dec-2027-ed25519-cliff-waystone-bc1z-and-bn254-pool-halt':
    'NIST set a Dec 31, 2027 cutoff for P-256 and Ed25519 as Waystone kept hidden secp256k1 leaves and Privacy Pools V1 halted deposits.',
  'doe-61-grid-emergencies-fuel-cell-neoclouds-and-gpu-credit-spreads':
    'After 61 DOE grid emergency orders in 2026, Axe Compute prepaid $65M ($211.67/kW/mo ex-power) and brought on-site fuel cells for 10 MW.',
  'gemini4-8k-exfiltration-state-ai-laws-vs-glm54-abliteration':
    'Alphabet disclosed a Gemini 4 code leak as NY capped first-offense fines at $1M (<0.2%)—hours after 754B GLM-5.4 went uncensored.',
  'cve-2026-70094-ai-ide-fork-lag-and-folder-open-rce':
    'Microsoft fixed CVE-2026-70094 on Nov 10, yet AI IDE forks stayed 40 versions behind—or turned off Workspace Trust by default.',
  'aave-kelp-bad-debt-clearance-and-defi-lending-tvl-split':
    'Aave cleared 52,964 WETH on Ethereum eight months post-exploit via a $63M DAO rescue, leaving 29,835 WETH on Arbitrum in court.',
  'bitcoin-difficulty-thermostat-vs-solana-agave5-pq-backup-keys':
    "Bitcoin's -5.94% difficulty reset added +6.3% mechanical relief inside a 14.8% price-aided bounce; Solana's Mar 31 PQ shield stays opt-in.",
  'bittensor-risc0-pq-migration-exploit-and-halt':
    "Upstream v3.2.0 shipped Dec 15; Bittensor's vendored verifier lagged 15 days until Dec 30's drain forced an 11h halt and Runtime 606/607.",
  'projectdiscovery-neo-ai-red-team-nuclei-supply-chain':
    'DeepSeek V4.1 Flash (~24,600 calls) popped PR #18115 at 04:01 UTC; the release lived 88m (04:44-06:12) while Actions dumped ENVHEX.',
  'ethereum-eip8560-slashing-pause-vs-zcash-hinoki-pq':
    "Epoch 501,248 (Jan 7) blocks 1-proof wipes of 7,464 top validators with zero Izar lookback; NU9's 40 KB Ledger Key Switch takes 15m.",
  'genius-act-jan18-perimeter-and-sec-50x-stablecoin-haircut':
    'OCC/FDIC/Treasury GENIUS rules take hold by Jan 18, 2027; SEC 34-107081 stays proposed while exchange delisting runs to July 2028.',
};

/**
 * Resolve the editorial cartoon caption for display below a plate frame.
 * Prefers dynamic D1 `caption`, then canonical fallback map, then a tight final sentence.
 */
export function resolveRoastCaption(
  roast: Pick<RoastSignalRecord, 'slug' | 'caption' | 'roastBody' | 'title'>
): string {
  const dynamic = roast.caption?.trim();
  if (dynamic) return dynamic;
  const fallback = ROAST_CAPTION_FALLBACKS[roast.slug];
  if (fallback) return fallback;
  const closing = roast.roastBody.match(/[^.!?]+[.!?]$/)?.[0]?.trim() || roast.title;
  return wordTrim(closing, 120);
}
