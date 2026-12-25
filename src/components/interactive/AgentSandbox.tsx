import { useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Cpu,
  FileCheck2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';

interface SandboxStep {
  num: string;
  id: 'intent' | 'policy' | 'settlement' | 'receipt';
  title: string;
  badge: string;
  subtitle: string;
  normalTitle: string;
  attackTitle: string;
  normalTrace: string;
  attackTrace: string;
  metrics: { label: string; value: string }[];
}

const STEPS: SandboxStep[] = [
  {
    num: '01',
    id: 'intent',
    title: 'Natural Intent',
    badge: 'Probabilistic LLM',
    subtitle: 'Agent proposes a bounded action — never holds raw private keys.',
    normalTitle: 'Structured EIP-712 Intent Drafted',
    attackTitle: 'Prompt Injection Tries Unbounded Drain',
    normalTrace: `{
  "agentId": "max-block-worker-04",
  "action": "PAY_INFERENCE_API",
  "endpoint": "https://compute.example/v1/infer",
  "amountUsdc": "0.0020",
  "chainId": 8453
}`,
    attackTrace: `{
  "agentId": "compromised-runtime",
  "action": "TRANSFER_ALL_TREASURY",
  "recipient": "0x9999...drainer",
  "amountUsdc": "250000.00",
  "bypassGuardrail": true
}`,
    metrics: [
      { label: 'Signer Model', value: 'Scoped Session Key' },
      { label: 'Root Key Exposed', value: 'Zero (Offline)' },
    ],
  },
  {
    num: '02',
    id: 'policy',
    title: 'Session-Key Policy Hook',
    badge: 'Deterministic On-Chain',
    subtitle: 'ERC-4337 Paymaster & Module verify epoch spend cap and calldata selector.',
    normalTitle: 'PASSED · Within 25 USDC/epoch Spend Cap',
    attackTitle: 'BLOCKED · Violates Selector & Spend Cap Policy',
    normalTrace: `validateUserOp(op) => {
  sessionKey.ttlRemaining: "03h 41m",
  epochSpent: "$0.14 / $25.00 USDC cap",
  targetAllowlist: MATCHED (0x402a...PayRouter),
  result: "0x00 (AUTHORIZED)"
}`,
    attackTrace: `validateUserOp(op) => {
  requestedSpend: "$250,000.00" > "$25.00 cap",
  recipientCheck: REJECTED (not in allowlist),
  revertReason: "ERR_POLICY_SPEND_CAP_EXCEEDED",
  treasuryLoss: "$0.00"
}`,
    metrics: [
      { label: 'Policy Engine', value: 'ERC-7579 Hook' },
      { label: 'Early 7702 Traps', value: '>97% Sweepers' },
    ],
  },
  {
    num: '03',
    id: 'settlement',
    title: 'HTTP 402 Settlement',
    badge: 'Machine Micropayment',
    subtitle: 'Sub-cent USDC channel clears machine-to-machine inference in <300ms.',
    normalTitle: '402 Challenge Settled Without Credit Card',
    attackTitle: 'Zero Funds Disbursed on Failed Policy',
    normalTrace: `← HTTP/1.1 402 Payment Required
  X-Payment-Network: base-mainnet
  X-Payment-Amount: 2000 (0.002 USDC)
→ X-PAYMENT: 0x8f41c9...signedUserOp
← HTTP/1.1 200 OK (Inference Stream Ready)`,
    attackTrace: `← HTTP/1.1 403 Forbidden
  X-Settlement-Status: ABORTED_PRE_MEMPOOL
  Gas Consumed: 0 wei (Validation Rejected)`,
    metrics: [
      { label: 'Typical x402 Ticket', value: '$0.001–$0.01' },
      { label: 'Legacy Card Floor', value: '$0.30 + 2.9%' },
    ],
  },
  {
    num: '04',
    id: 'receipt',
    title: 'ZK / TEE Receipt',
    badge: 'Verifiable Audit',
    subtitle: 'Hardware enclave attestation + on-chain receipt settle counterparty trust.',
    normalTitle: 'Cryptographic Receipt Logged to Audit Trail',
    attackTitle: 'Security Alert Dispatched · Session Key Revoked',
    normalTrace: `{
  "receiptHash": "0x7c3a91...402e",
  "teeMeasurement": "SEV-SNP_ATTESTED",
  "outputDigest": "sha256:9b21...ff02",
  "settlementTx": "CONFIRMED (L2 Block #24,819,041)"
}`,
    attackTrace: `{
  "alert": "SESSION_KEY_AUTO_REVOKED",
  "rootTreasury": "INTACT ($250,000.00 untouched)",
  "incidentHash": "0xdead...beef",
  "status": "CONTAINED_AT_ENTRYPOINT"
}`,
    metrics: [
      { label: 'B200 CC Overhead', value: '1%–3% Tuned' },
      { label: 'FlashProve 400B', value: '~70x–95x vLLM' },
    ],
  },
];

export default function AgentSandbox() {
  const [stepIdx, setStepIdx] = useState(0);
  const [simulateAttack, setSimulateAttack] = useState(false);

  const current = STEPS[stepIdx];

  return (
    <div className="border border-grid grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-grid bg-canvas">
      {/* Left Flush 1px Hairline Step Rows (Zero Nested Cards) */}
      <div className="lg:col-span-5 flex flex-col justify-between">
        <div className="divide-y divide-grid">
          {STEPS.map((st, idx) => {
            const active = idx === stepIdx;
            return (
              <button
                key={st.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStepIdx(idx)}
                className={`w-full text-start p-5 transition-colors cursor-pointer flex items-start justify-between gap-3 border-s-2 ${
                  active
                    ? 'border-s-brand bg-elevated'
                    : 'border-s-transparent hover:bg-elevated/60'
                }`}
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <span
                      className={`px-2 py-0.5 rounded-[2px] font-semibold ${
                        active ? 'bg-indigo text-white' : 'bg-sunken text-secondary'
                      }`}
                    >
                      {st.num}/04
                    </span>
                    <span className="text-muted uppercase tracking-wider">{st.badge}</span>
                  </div>
                  <p className="font-sans font-bold text-base text-ink">{st.title}</p>
                  <p className="text-xs text-muted leading-relaxed">{st.subtitle}</p>
                </div>
                <ChevronRight
                  className={`size-4 shrink-0 mt-1 transition-transform ${
                    active ? 'text-brand translate-x-0.5' : 'text-muted'
                  }`}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>

        {/* Flush Scenario Toggle Strip */}
        <div className="p-4 sm:px-5 border-t border-grid bg-elevated/40 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted block">
              Execution Scenario
            </span>
            <span className="text-xs font-semibold text-ink">
              {simulateAttack ? 'Simulated Prompt-Injection Drain' : 'Nominal Autonomous Flow'}
            </span>
          </div>
          <div className="inline-flex border border-control bg-canvas rounded-[2px]">
            <button
              type="button"
              aria-pressed={!simulateAttack}
              onClick={() => setSimulateAttack(false)}
              className={`px-3 py-1 font-mono text-[11px] cursor-pointer transition-colors ${
                !simulateAttack ? 'bg-indigo text-white font-semibold' : 'text-secondary hover:text-ink'
              }`}
            >
              Valid Flow
            </button>
            <button
              type="button"
              aria-pressed={simulateAttack}
              onClick={() => setSimulateAttack(true)}
              className={`px-3 py-1 font-mono text-[11px] border-s border-grid cursor-pointer transition-colors ${
                simulateAttack ? 'bg-brand text-[#09090b] font-semibold' : 'text-secondary hover:text-ink'
              }`}
            >
              Test Attack
            </button>
          </div>
        </div>
      </div>

      {/* Right Sharp Execution Simulator Panel (Zero Outer Box Nesting) */}
      <div className="lg:col-span-7 bg-[#0d0d10] text-white flex flex-col justify-between">
        <div>
          <div className="px-5 py-3.5 border-b border-white/10 bg-[#131317] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs">
              <Terminal className="size-3.5 text-[#38bdf8]" aria-hidden="true" />
              <span className="font-semibold tracking-wide">AGENT STACK SIMULATOR</span>
              <span className="text-white/40">&middot;</span>
              <span className="text-white/75">STEP {current.num}</span>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[2px] font-mono text-[11px] font-semibold border ${
                simulateAttack
                  ? 'bg-[#ff4d00]/20 text-[#ffb394] border-[#ff4d00]/45'
                  : 'bg-[#38bdf8]/15 text-[#bae6fd] border-[#38bdf8]/40'
              }`}
            >
              {simulateAttack ? (
                <ShieldAlert className="size-3" aria-hidden="true" />
              ) : (
                <ShieldCheck className="size-3" aria-hidden="true" />
              )}
              <span>{simulateAttack ? 'ATTACK CONTAINED' : 'POLICY VERIFIED'}</span>
            </span>
          </div>

          <div className="px-5 pt-5 grid grid-cols-4 gap-2">
            {STEPS.map((st, idx) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStepIdx(idx)}
                className="text-start space-y-1.5 cursor-pointer group"
              >
                <div
                  className={`h-1 transition-colors ${
                    idx <= stepIdx
                      ? simulateAttack && idx >= 1
                        ? 'bg-[#ff4d00]'
                        : 'bg-gradient-to-r from-[#7c3aed] to-[#38bdf8]'
                      : 'bg-white/10'
                  }`}
                />
                <span
                  className={`font-mono text-[10px] uppercase block truncate ${
                    idx === stepIdx ? 'text-white font-semibold' : 'text-white/50 group-hover:text-white/80'
                  }`}
                >
                  {st.num} {st.title.split(' ')[0]}
                </span>
              </button>
            ))}
          </div>

          <div className="p-5 sm:p-7 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#c4b5fd]">
                  {current.badge}
                </p>
                <h3 className="font-sans font-bold text-xl sm:text-2xl text-white mt-0.5">
                  {simulateAttack ? current.attackTitle : current.normalTitle}
                </h3>
              </div>
              <span className="size-9 border border-white/15 bg-white/5 inline-flex items-center justify-center shrink-0 rounded-[2px]">
                {current.id === 'intent' && <Cpu className="size-4 text-[#c4b5fd]" aria-hidden="true" />}
                {current.id === 'policy' && (
                  simulateAttack
                    ? <Lock className="size-4 text-[#ff4d00]" aria-hidden="true" />
                    : <CheckCircle2 className="size-4 text-[#38bdf8]" aria-hidden="true" />
                )}
                {current.id === 'settlement' && <Zap className="size-4 text-[#38bdf8]" aria-hidden="true" />}
                {current.id === 'receipt' && <FileCheck2 className="size-4 text-[#c4b5fd]" aria-hidden="true" />}
              </span>
            </div>

            <pre className="p-4 bg-[#070709] border border-white/10 font-mono text-xs leading-relaxed text-[#e4e4e7] overflow-x-auto rounded-none">
              <code>{simulateAttack ? current.attackTrace : current.normalTrace}</code>
            </pre>
          </div>
        </div>

        <div className="px-5 sm:px-7 py-4 border-t border-white/10 bg-[#131317] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-6">
            {current.metrics.map((m) => (
              <div key={m.label}>
                <span className="font-mono text-[10px] uppercase tracking-wider text-white/55 block">
                  {m.label}
                </span>
                <span className="font-mono text-xs font-semibold text-white">{m.value}</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setStepIdx((i) => (i + 1) % STEPS.length)}
            className="px-4 py-2 rounded-[2px] bg-[#ff4d00] text-[#09090b] font-mono text-xs font-bold uppercase tracking-wider hover:brightness-110 cursor-pointer transition-all"
          >
            {stepIdx < STEPS.length - 1 ? 'Next Step →' : 'Replay Stack ↺'}
          </button>
        </div>
      </div>
    </div>
  );
}
