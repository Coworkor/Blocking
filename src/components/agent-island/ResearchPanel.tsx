import { useEffect, type SyntheticEvent } from 'react';
import { ExternalLink, Lock, Square } from 'lucide-react';
import { isSafeMarkdownUrl } from '../../lib/markdown-ast';
import { buildXIntentUrl } from '../../lib/share';
import { verdictBadgeDarkClass } from '../../lib/verdict';
import {
  cancelResearchRun,
  executeMaxBlockResearch,
  loadMyBriefs,
  openUnlockGate,
  updateMaxBlockState,
  useMaxBlockStore,
} from './maxBlockStore';
import RichMarkdown from './RichMarkdown';

export default function ResearchPanel({
  idPrefix,
  compact = false,
}: {
  idPrefix: string;
  compact?: boolean;
}) {
  const store = useMaxBlockStore();

  useEffect(() => {
    if (store.tab === 'research' && store.auth.authenticated && !store.myBriefsLoaded) {
      void loadMyBriefs();
    }
  }, [store.tab, store.auth.authenticated, store.myBriefsLoaded]);

  const handleSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!store.researchQuery.trim()) return;
    void executeMaxBlockResearch(store.researchQuery);
  };

  const result = store.researchResult;
  const telemetry = result?.telemetry;
  const assets =
    Array.isArray(telemetry?.matchedAssets) && telemetry.matchedAssets.length > 0
      ? telemetry.matchedAssets
      : telemetry?.matchedAsset
        ? [telemetry.matchedAsset]
        : [];
  const verifiedCitations = (telemetry?.webCitations ?? []).filter(
    (c): c is { title?: string; url: string } => Boolean(c?.url && isSafeMarkdownUrl(c.url))
  );
  const pastPreSynthesis =
    store.researchStageKey === 'synthesis' || store.researchStageKey === 'persisting';

  return (
    <div
      id={`${idPrefix}-panel-research`}
      role="tabpanel"
      aria-labelledby={`${idPrefix}-tab-research`}
      className={`flex-1 overflow-y-auto px-3.5 py-4 space-y-4 ${
        compact ? 'max-h-[58dvh]' : 'min-h-[340px]'
      }`}
    >
      {!store.auth.authenticated && (
        <div className="p-4 rounded-[2px] border border-[#7c3aed]/40 bg-[#7c3aed]/12 space-y-2.5">
          <div className="flex items-center gap-2 font-mono text-xs text-[#ddd6fe] font-semibold">
            <Lock className="size-3.5" aria-hidden="true" />
            <span>Deep Research requires a verified email (free · 5 briefs/day)</span>
          </div>
          <p className="text-xs text-zinc-300 leading-relaxed">
            Runs domain precheck, live CoinGecko + DeFiLlama telemetry, web verification, and saves a permanent unlisted share URL in your history.
          </p>
          <button
            type="button"
            onClick={() =>
              openUnlockGate(
                store.researchQuery.trim()
                  ? { kind: 'research', query: store.researchQuery.trim(), forceRefresh: false }
                  : undefined
              )
            }
            className="min-h-[36px] px-4 rounded-[2px] bg-[#ff4d00] text-[#09090b] font-mono text-xs font-bold uppercase tracking-wider hover:brightness-110 cursor-pointer"
          >
            Verify Email to Unlock →
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-2">
        <label
          htmlFor={`${idPrefix}-research-input`}
          className="font-mono text-[10px] uppercase tracking-widest text-zinc-400 block"
        >
          Protocol / Thesis Diligence Query
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            id={`${idPrefix}-research-input`}
            type="text"
            value={store.researchQuery}
            onChange={(e) => updateMaxBlockState({ researchQuery: e.target.value })}
            disabled={store.researchLoading}
            placeholder="e.g. Audit Virtuals Protocol FDV vs organic agent revenue"
            className="flex-1 min-h-[42px] px-3 rounded-[2px] border border-control bg-stage text-base sm:text-sm text-white placeholder:text-muted outline-none focus:border-[#a78bfa]"
          />
          <button
            type="submit"
            disabled={store.researchLoading || store.researchQuery.trim().length < 3}
            className="min-h-[42px] px-4 rounded-[2px] bg-[#ff4d00] text-[#09090b] font-mono text-xs font-bold uppercase tracking-wider hover:brightness-110 disabled:opacity-40 cursor-pointer shrink-0"
          >
            {store.researchLoading ? 'Running...' : 'Run Brief'}
          </button>
        </div>
        {store.auth.authenticated && (
          <p className="font-mono text-[10px] text-zinc-400">
            Verified quota: {store.auth.researchRemaining}/{store.auth.researchLimit || 5} Deep Research briefs remaining today (UTC).
          </p>
        )}
      </form>

      {/* Scoped Live Stage Progress + Cancel */}
      {store.researchLoading && (
        <div
          role="status"
          className="p-3.5 rounded-[2px] border border-[#38bdf8]/40 bg-[#38bdf8]/10 space-y-2"
        >
          <div className="flex items-center justify-between gap-3">
            <span className="font-mono text-xs text-[#7dd3fc] animate-pulse">
              {store.researchStage || 'Running Deep Research pipeline...'}
            </span>
            <button
              type="button"
              onClick={cancelResearchRun}
              className="inline-flex items-center gap-1 min-h-[28px] px-2.5 rounded-[2px] border border-white/20 hover:bg-white/10 font-mono text-[11px] text-zinc-200 cursor-pointer shrink-0"
            >
              <Square className="size-3 fill-current" aria-hidden="true" />
              <span>Cancel</span>
            </button>
          </div>
          {pastPreSynthesis && (
            <p className="font-mono text-[10px] text-zinc-400">
              Stopping mid-run keeps today&apos;s reserved brief slot used.
            </p>
          )}
        </div>
      )}

      {/* Structured Error Banner + Telegram Fallback */}
      {store.researchError && (
        <div
          role="alert"
          className="p-3.5 rounded-[2px] border border-[#ff4d00]/45 bg-[#ff4d00]/12 space-y-2 font-mono text-xs text-[#ffb499]"
        >
          <p>{store.researchError}</p>
          {(store.researchErrorCode === 'RESEARCH_LIMIT' || store.researchError.includes('5/5')) && (
            <a
              href="https://t.me/blocking_net"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-[#7dd3fc] hover:underline"
            >
              Ask the community on Telegram @blocking_net ↗
            </a>
          )}
        </div>
      )}

      {/* Complete Brief Result Card */}
      {result && (
        <article className="p-4 rounded-[2px] border border-grid bg-white/[0.03] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <span className="font-mono text-[10px] uppercase tracking-widest text-[#c4b5fd] font-semibold">
              {result.topicTag} · {result.isListed ? 'FEATURED' : 'UNLISTED LINK'}
            </span>
            <span className={`px-2 py-0.5 rounded-[2px] font-mono text-[10px] font-bold ${verdictBadgeDarkClass(result.verdictBadge)}`}>
              {result.verdictBadge}
            </span>
          </div>

          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-sans font-bold text-base text-white">{result.query}</h3>
            <span className="font-mono text-sm font-bold text-[#38bdf8] tabular-nums">
              {result.xSentimentScore}/100 Conviction
            </span>
          </div>

          {(assets.length > 0 || (telemetry?.matchedProtocols?.length ?? 0) > 0) && (
            <div className="p-2.5 rounded-[2px] border border-white/10 bg-black/35 font-mono text-[11px] text-zinc-200 space-y-1">
              {assets.map((asset, i) => (
                <div key={`${asset.symbol}-${i}`} className="flex flex-wrap gap-3">
                  <strong className="text-white">{asset.name} ({asset.symbol})</strong>
                  {typeof asset.priceUsd === 'number' && <span>${asset.priceUsd.toLocaleString()}</span>}
                  {typeof asset.marketCapUsd === 'number' && (
                    <span>MCap ${Math.round(asset.marketCapUsd / 1e6).toLocaleString()}M</span>
                  )}
                  {typeof asset.fdvUsd === 'number' && (
                    <span>FDV ${Math.round(asset.fdvUsd / 1e6).toLocaleString()}M</span>
                  )}
                </div>
              ))}
              {telemetry?.matchedProtocols?.map((p, i) =>
                p.name && typeof p.tvlUsd === 'number' ? (
                  <div key={`${p.name}-${i}`}>
                    DeFiLlama TVL ({p.name}): ${Math.round(p.tvlUsd / 1e6).toLocaleString()}M
                  </div>
                ) : null
              )}
            </div>
          )}

          {result.keyRisks.length > 0 && (
            <div className="p-3 rounded-[2px] border border-[#ff4d00]/40 bg-[#ff4d00]/10 space-y-1.5">
              <h4 className="font-mono text-[10px] uppercase tracking-widest text-[#ffb499] font-bold">
                Key Risks Identified
              </h4>
              <ul className="list-disc ps-4 space-y-1 text-xs text-zinc-200">
                {result.keyRisks.map((risk, idx) => (
                  <li key={idx}>{risk}</li>
                ))}
              </ul>
            </div>
          )}

          <RichMarkdown content={result.summaryMd} />

          {verifiedCitations.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                Verified Web Sources
              </p>
              <ul className="flex flex-wrap gap-2">
                {verifiedCitations.slice(0, 6).map((c) => (
                  <li key={c.url}>
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer ugc"
                      className="font-mono text-[10px] text-[#7dd3fc] hover:underline"
                    >
                      {c.title || c.url} ↗
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
            <a
              href={`/briefs/${result.slug}`}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 rounded-[2px] bg-white text-[#09090b] font-mono text-xs font-bold hover:brightness-95"
            >
              <span>Open Full Brief</span>
              <ExternalLink className="size-3" aria-hidden="true" />
            </a>
            <a
              href={buildXIntentUrl({
                kind: 'brief',
                title: result.query,
                hook: `Verdict: ${result.verdictBadge} (Conviction ${result.xSentimentScore}/100)`,
                url: `https://blocking.net/briefs/${result.slug}`,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center min-h-[34px] px-3.5 rounded-[2px] border border-white/20 text-zinc-200 font-mono text-xs hover:bg-white/10"
            >
              Share on X ↗
            </a>
          </div>
        </article>
      )}

      {/* My Briefs History */}
      {store.auth.authenticated && store.myBriefs.length > 0 && (
        <section aria-label="My saved briefs" className="space-y-2 pt-2 border-t border-white/10">
          <h4 className="font-mono text-[10px] uppercase tracking-widest text-zinc-400">
            My Recent Briefs ({store.myBriefs.length})
          </h4>
          <ul className="divide-y divide-white/10 border border-white/10 bg-black/25">
            {store.myBriefs.map((b) => (
              <li key={b.id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                <a
                  href={`/briefs/${b.slug}`}
                  className="text-xs text-zinc-200 hover:text-white truncate flex-1"
                >
                  {b.query}
                </a>
                <span className={`px-1.5 py-0.5 rounded-[2px] font-mono text-[9px] shrink-0 ${verdictBadgeDarkClass(b.verdictBadge)}`}>
                  {b.verdictBadge}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
