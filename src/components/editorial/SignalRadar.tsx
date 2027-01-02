import { useState, type SyntheticEvent } from 'react';
import { Flame, ArrowUpRight, ArrowUp } from 'lucide-react';
import BrandMark from '../BrandMark';

export interface RadarSignalItem {
  slug: string;
  title: string;
  kicker: string;
  verdictStamp: string;
  xHeatScore: number;
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'hype', label: 'Hype Alerts' },
  { id: 'shipping', label: 'Shipping' },
] as const;

export default function SignalRadar({ signals }: { signals: RadarSignalItem[] }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all');
  const [quickPrompt, setQuickPrompt] = useState('');

  const filtered = signals.filter((s) => {
    if (filter === 'all') return true;
    if (filter === 'shipping') return s.verdictStamp.includes('SHIPPING');
    return !s.verdictStamp.includes('SHIPPING');
  });

  const handleQuickAsk = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    const prompt = quickPrompt.trim() || 'Roast the top AI × crypto hype narrative this week and extract 3 concrete risks.';
    setQuickPrompt('');
    window.dispatchEvent(new CustomEvent('blocking:ask-max', { detail: { prompt } }));
  };

  return (
    <div className="bg-canvas flex flex-col justify-between h-full">
      <div>
        <div className="px-5 sm:px-6 py-3.5 border-b border-grid bg-elevated flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="size-3.5 text-brand" aria-hidden="true" />
            <h2 className="font-mono text-xs uppercase tracking-widest font-semibold text-ink">
              Signal Radar
            </h2>
          </div>

          <div className="flex items-center border border-control bg-canvas rounded-[2px]">
            {FILTERS.map((f, idx) => {
              const pressed = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => setFilter(f.id)}
                  className={`px-3 py-1 font-mono text-[11px] font-medium cursor-pointer transition-colors ${
                    idx > 0 ? 'border-s border-grid' : ''
                  } ${
                    pressed ? 'bg-ink text-canvas font-semibold' : 'text-secondary hover:text-ink'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        <ul className="divide-y divide-grid">
          {filtered.slice(0, 5).map((s) => {
            const isShipping = s.verdictStamp.includes('SHIPPING');
            return (
              <li key={s.slug}>
                <a
                  href={`/signals/${s.slug}`}
                  className="block px-5 sm:px-6 py-4 hover:bg-elevated border-s-2 border-s-transparent hover:border-s-brand transition-colors group"
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className={isShipping ? 'eth-pill-teal' : 'eth-pill-coral'}>
                      {s.verdictStamp}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="hidden sm:inline-block w-10 h-1 bg-sunken overflow-hidden rounded-[1px]" aria-hidden="true">
                        <span
                          className={`block h-full ${isShipping ? 'bg-eth-cyan' : 'bg-brand'}`}
                          style={{ width: `${Math.max(12, Math.min(100, s.xHeatScore))}%` }}
                        />
                      </span>
                      <span className="font-mono text-[11px] text-muted tabular-nums font-medium">
                        HEAT {s.xHeatScore}
                      </span>
                    </div>
                  </div>
                  <p className="text-sm font-semibold tracking-[-0.01em] text-ink group-hover:text-brand-ink leading-snug line-clamp-2 transition-colors">
                    {s.title}
                  </p>
                </a>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="p-5 sm:px-6 border-t border-grid bg-elevated/50 space-y-3">
        <form
          onSubmit={handleQuickAsk}
          className="flex items-center gap-2 border border-control bg-canvas ps-3.5 pe-1.5 py-1.5 rounded-[2px] focus-within:border-brand transition-colors"
        >
          <BrandMark size={14} accent="var(--accent-eth-cyan, #38bdf8)" className="shrink-0 text-ink" />
          <label htmlFor="radar-max-ask" className="visually-hidden">
            Ask Max Block to fact-check any project
          </label>
          <input
            id="radar-max-ask"
            type="text"
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            placeholder="Ask Max Block to audit any narrative..."
            className="flex-1 min-w-0 bg-transparent text-xs text-ink placeholder:text-muted outline-none"
          />
          <button
            type="submit"
            aria-label="Send to Max Block"
            className="size-8 rounded-[2px] bg-brand text-[#09090b] inline-flex items-center justify-center hover:brightness-110 cursor-pointer shrink-0 transition-all"
          >
            <ArrowUp className="size-4" aria-hidden="true" />
          </button>
        </form>

        <div className="flex items-center justify-between font-mono text-[11px]">
          <a
            href="/signals"
            className="font-semibold text-ink hover:text-brand inline-flex items-center gap-1 transition-colors"
          >
            <span>Full Roast Archive</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </a>
          <span className="text-muted">Updated 07:00 UTC</span>
        </div>
      </div>
    </div>
  );
}
