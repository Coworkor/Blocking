import { useState } from 'react';
import { Pause, Play } from 'lucide-react';

export interface TickerItem {
  slug: string;
  topicTag: string;
  query: string;
  verdictBadge: string;
  xSentimentScore: number;
}

export default function BriefsTicker({ items }: { items: TickerItem[] }) {
  const [paused, setPaused] = useState(false);

  if (!items.length) return null;

  return (
    <div className="w-full max-w-full min-w-0 px-4 sm:px-6 py-3 flex items-center gap-3 overflow-hidden bg-elevated/50 border-b border-grid">
      <div className="flex items-center gap-2 shrink-0 px-3 py-1 rounded-[2px] border border-grid bg-canvas">
        <span className="inline-block size-2 rounded-full bg-eth-cyan animate-pulse" aria-hidden="true" />
        <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-ink">
          Live Briefs
        </span>
      </div>

      <div
        className="ticker-viewport flex-1 overflow-x-auto sm:overflow-hidden min-w-0"
        aria-label="Latest public AI research briefs"
      >
        <div className="ticker-track gap-6 items-center" data-paused={paused ? 'true' : 'false'}>
          {items.map((item) => (
            <a
              key={item.slug}
              href={`/briefs/${item.slug}`}
              className="inline-flex items-center gap-2.5 whitespace-nowrap font-mono text-xs text-ink hover:text-brand transition-colors"
            >
              <span className="px-2 py-0.5 rounded-[2px] text-[10px] border border-grid bg-canvas text-secondary">
                {item.topicTag}
              </span>
              <span className="font-sans font-medium truncate max-w-[260px] sm:max-w-[340px]">
                {item.query}
              </span>
              <span className="text-eth-cyan font-semibold tabular-nums">
                {item.xSentimentScore}/100
              </span>
            </a>
          ))}
          <div className="hidden sm:inline-flex items-center gap-6" aria-hidden="true">
            {items.map((item) => (
              <a
                key={`dup-${item.slug}`}
                href={`/briefs/${item.slug}`}
                tabIndex={-1}
                className="inline-flex items-center gap-2.5 whitespace-nowrap font-mono text-xs text-ink hover:text-brand transition-colors"
              >
                <span className="px-2 py-0.5 rounded-[2px] text-[10px] border border-grid bg-canvas text-secondary">
                  {item.topicTag}
                </span>
                <span className="font-sans font-medium truncate max-w-[340px]">{item.query}</span>
                <span className="text-eth-cyan font-semibold tabular-nums">
                  {item.xSentimentScore}/100
                </span>
              </a>
            ))}
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? 'Play live briefs ticker' : 'Pause live briefs ticker'}
        className="shrink-0 inline-flex items-center justify-center size-8 rounded-[2px] border border-control bg-canvas text-ink hover:bg-sunken cursor-pointer transition-colors"
      >
        {paused ? <Play className="size-3.5" aria-hidden="true" /> : <Pause className="size-3.5" aria-hidden="true" />}
      </button>
    </div>
  );
}
