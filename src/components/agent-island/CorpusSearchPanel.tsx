import { useEffect, useRef, type SyntheticEvent } from 'react';
import { Microscope, Search, Sparkles } from 'lucide-react';
import {
  COLLECTION_BADGE,
  SEARCH_FILTER_TABS,
  openMaxBlock,
  runMaxBlockSiteSearch,
  updateMaxBlockState,
  useMaxBlockStore,
} from './maxBlockStore';

export default function CorpusSearchPanel({
  idPrefix,
  compact = false,
  inputRef,
}: {
  idPrefix: string;
  compact?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const store = useMaxBlockStore();
  const internalRef = useRef<HTMLInputElement | null>(null);
  const resolvedRef = inputRef ?? internalRef;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (store.tab === 'search') {
        void runMaxBlockSiteSearch(store.searchQuery, store.searchType);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [store.searchQuery, store.searchType, store.tab]);

  const handleSubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    void runMaxBlockSiteSearch(store.searchQuery, store.searchType);
  };

  return (
    <div
      id={`${idPrefix}-panel-search`}
      role="tabpanel"
      aria-labelledby={`${idPrefix}-tab-search`}
      className={`flex-1 overflow-y-auto px-3.5 py-4 space-y-3.5 ${
        compact ? 'max-h-[58dvh]' : 'min-h-[340px]'
      }`}
    >
      <form onSubmit={handleSubmit} className="space-y-2.5">
        <label htmlFor={`${idPrefix}-search-input`} className="visually-hidden">
          Search BLOCKING corpus
        </label>
        <div className="relative">
          <Search
            className="size-4 text-zinc-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={resolvedRef}
            id={`${idPrefix}-search-input`}
            type="search"
            value={store.searchQuery}
            onChange={(e) => updateMaxBlockState({ searchQuery: e.target.value })}
            placeholder="Search reports, learn guides, glossary, roasts, briefs..."
            className="w-full min-h-[42px] ps-9 pe-3 rounded-[2px] border border-white/20 bg-[#141418] text-base sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-[#a78bfa]"
          />
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter results by collection">
          {SEARCH_FILTER_TABS.map((chip) => {
            const active = store.searchType === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => updateMaxBlockState({ searchType: chip.id })}
                className={`min-h-[32px] px-3 rounded-[2px] font-mono text-[11px] border cursor-pointer transition-colors ${
                  active
                    ? 'border-[#ff4d00] bg-[#ff4d00]/18 text-white font-semibold'
                    : 'border-white/15 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </form>

      {store.searchError && (
        <p role="alert" className="font-mono text-xs text-[#ffb499]">
          {store.searchError}
        </p>
      )}

      {store.searchLoading ? (
        <p role="status" className="font-mono text-xs text-zinc-400 py-6 text-center animate-pulse">
          Searching BLOCKING corpus...
        </p>
      ) : store.searchResults.length === 0 ? (
        <div className="p-5 rounded-sm border border-white/10 bg-white/[0.02] text-center space-y-3">
          <p className="text-xs text-zinc-300">
            {store.searchQuery.trim()
              ? `No exact corpus matches for "${store.searchQuery.trim()}".`
              : 'Type a keyword (e.g. EIP-7702, x402, DePIN, FDV) or explore recent entries.'}
          </p>
          {store.searchQuery.trim() && (
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() =>
                  openMaxBlock({ kind: 'companion', mode: 'ask', prompt: store.searchQuery.trim() })
                }
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-[2px] border border-white/20 bg-white/[0.05] hover:bg-white/10 font-mono text-[11px] text-white cursor-pointer"
              >
                <Sparkles className="size-3" aria-hidden="true" />
                <span>Ask Max Block</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openMaxBlock({ kind: 'research', query: store.searchQuery.trim() })
                }
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-[2px] bg-[#ff4d00] text-[#09090b] font-mono text-[11px] font-bold hover:brightness-110 cursor-pointer"
              >
                <Microscope className="size-3" aria-hidden="true" />
                <span>Run Deep Research Brief</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-white/10 border border-white/10 bg-black/25">
          {store.searchResults.map((hit) => (
            <li key={`${hit.type}:${hit.id}`}>
              <a
                href={hit.path}
                className="block px-3.5 py-3 hover:bg-white/[0.05] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#38bdf8]">
                    {COLLECTION_BADGE[hit.type] || hit.type.toUpperCase()}
                    {hit.category ? ` · ${hit.category}` : ''}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white leading-snug">{hit.title}</p>
                <p className="text-xs text-zinc-400 line-clamp-2">{hit.snippet}</p>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
