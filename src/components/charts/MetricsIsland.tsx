import { useState } from 'react';
import { BarChart3, CreditCard, Table2 } from 'lucide-react';

export interface ReportMetric {
  label: string;
  value: string;
  delta: string;
}

function parseNumericScore(raw: string): number {
  const cleaned = raw.replace(/[,$%+x~<>]/gi, '').trim();
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? Math.abs(num) : 0;
}

export default function MetricsIsland({
  title,
  metrics,
  publishedAt,
}: {
  title: string;
  metrics: ReportMetric[];
  publishedAt?: string;
}) {
  const [viewMode, setViewMode] = useState<'cards' | 'chart' | 'table'>('cards');

  if (!metrics?.length) return null;

  const nums = metrics.map((m) => parseNumericScore(m.value));
  const maxVal = Math.max(...nums, 1);
  const useLogScale = maxVal / Math.max(Math.min(...nums.filter((n) => n > 0), maxVal), 0.01) > 120;

  const barPercent = (n: number): number => {
    if (n <= 0) return 14;
    if (useLogScale) {
      const logMax = Math.log10(maxVal + 1);
      return Math.max(14, Math.min(100, (Math.log10(n + 1) / Math.max(logMax, 1)) * 100));
    }
    return Math.max(14, Math.min(100, (n / maxVal) * 100));
  };

  return (
    <section aria-label={`${title} editorial benchmark summary`} className="mb-8 py-7 border-y border-grid">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-5 border-b border-grid">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-widest text-indigo-ink font-semibold block">
            Editorial Benchmark Summary {publishedAt ? `· Snapshot ${publishedAt}` : ''}
          </span>
          <h2 className="font-sans font-bold text-lg sm:text-xl tracking-tight text-ink mt-0.5">{title}</h2>
        </div>

        <div className="inline-flex border border-control bg-canvas rounded-[2px]">
          <button
            type="button"
            aria-pressed={viewMode === 'cards'}
            onClick={() => setViewMode('cards')}
            className={`px-3 py-1.5 font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'cards' ? 'bg-ink text-canvas font-semibold' : 'text-secondary hover:text-ink'
            }`}
          >
            <CreditCard className="size-3.5" aria-hidden="true" />
            <span>Cards</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'chart'}
            onClick={() => setViewMode('chart')}
            className={`px-3 py-1.5 font-mono text-[11px] border-x border-grid inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'chart' ? 'bg-ink text-canvas font-semibold' : 'text-secondary hover:text-ink'
            }`}
          >
            <BarChart3 className="size-3.5" aria-hidden="true" />
            <span>Chart</span>
          </button>
          <button
            type="button"
            aria-pressed={viewMode === 'table'}
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 font-mono text-[11px] inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              viewMode === 'table' ? 'bg-ink text-canvas font-semibold' : 'text-secondary hover:text-ink'
            }`}
          >
            <Table2 className="size-3.5" aria-hidden="true" />
            <span>Table</span>
          </button>
        </div>
      </div>

      {viewMode === 'cards' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-grid divide-y sm:divide-y-0 sm:divide-x divide-grid bg-canvas">
          {metrics.map((m) => (
            <div key={m.label} className="p-4 sm:p-5">
              <p className="font-mono text-[11px] uppercase tracking-wide text-muted mb-1.5">
                {m.label}
              </p>
              <p className="font-sans text-2xl font-bold tracking-tight text-ink tabular-nums">
                {m.value}
              </p>
              <p className="font-mono text-[11px] text-eth-cyan mt-1.5">{m.delta}</p>
            </div>
          ))}
        </div>
      )}

      {viewMode === 'chart' && (
        <div role="region" aria-label={`${title} visual chart`} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-secondary">
            <span>VISUAL MAGNITUDE BREAKDOWN {useLogScale ? '(LOG-NORMALIZED)' : '(LINEAR)'}</span>
            <span>{metrics.length} BENCHMARKS</span>
          </div>

          <div className="space-y-4">
            {metrics.map((m) => {
              const pct = Math.round(barPercent(parseNumericScore(m.value)));
              return (
                <div key={m.label} className="space-y-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="min-w-0">
                      <span className="font-mono text-xs uppercase tracking-wide font-semibold text-ink">
                        {m.label}
                      </span>
                      <span className="font-mono text-xs text-muted ms-2 hidden sm:inline">
                        &middot; {m.delta}
                      </span>
                    </div>
                    <span className="font-sans text-base sm:text-lg font-extrabold tabular-nums text-ink shrink-0">
                      {m.value}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-muted sm:hidden">{m.delta}</p>
                  <div className="h-3.5 w-full rounded-[2px] bg-sunken overflow-hidden border border-grid/70">
                    <div
                      className="h-full rounded-[1px] bg-gradient-to-r from-[#6d28d9] via-[#38bdf8] to-[#ff4d00] transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === 'table' && (
        <div className="overflow-x-auto border-y border-grid">
          <table className="w-full text-sm border-collapse">
            <caption className="visually-hidden">{title} editorial benchmark metrics</caption>
            <thead>
              <tr className="border-b border-grid font-mono text-xs text-muted uppercase">
                <th scope="col" className="py-3 text-start font-medium">
                  Metric
                </th>
                <th scope="col" className="py-3 text-start font-medium">
                  Reported Figure
                </th>
                <th scope="col" className="py-3 text-start font-medium">
                  Context / Delta
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-grid">
              {metrics.map((m) => (
                <tr key={m.label}>
                  <td className="py-3 pe-4 font-medium text-ink">{m.label}</td>
                  <td className="py-3 pe-4 font-sans font-bold tabular-nums text-ink">{m.value}</td>
                  <td className="py-3 font-mono text-xs text-eth-cyan">{m.delta}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
