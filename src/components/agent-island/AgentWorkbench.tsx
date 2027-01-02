import { useEffect, useRef } from 'react';
import { LogOut } from 'lucide-react';
import BrandMark from '../BrandMark';
import CompanionPanel from './CompanionPanel';
import CorpusSearchPanel from './CorpusSearchPanel';
import McpPlayground from './McpPlayground';
import ResearchPanel from './ResearchPanel';
import WorkbenchTabs from './WorkbenchTabs';
import {
  hasSessionHintCookie,
  hydrateMaxBlockClient,
  openUnlockGate,
  refreshMaxBlockAuth,
  registerEmbeddedSurface,
  signOutMaxBlock,
  updateMaxBlockState,
  useMaxBlockStore,
} from './maxBlockStore';

export default function AgentWorkbench() {
  const store = useMaxBlockStore();
  const rootRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    hydrateMaxBlockClient();
    // Respect session hint cookie to avoid unnecessary /api/auth/me calls for anonymous readers
    if (hasSessionHintCookie() && !store.auth.loaded) {
      void refreshMaxBlockAuth();
    }

    registerEmbeddedSurface({
      scrollIntoView: () => rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      focusSearch: () => searchInputRef.current?.focus(),
    });

    return () => {
      registerEmbeddedSurface(null);
    };
  }, []);

  return (
    <section
      ref={rootRef}
      aria-label="Max Block embedded workbench"
      className="max-block-workbench border-b border-grid bg-[#0d0d10] text-zinc-100"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 flex flex-col min-w-0">
          <div className="px-4 py-2.5 border-b border-white/10 bg-[#111114] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-mono text-xs">
              <BrandMark size={16} accent="var(--accent-eth-cyan, #38bdf8)" className="shrink-0 text-[#fafafa]" />
              <span className="font-bold text-white uppercase tracking-wider">
                Max Block Workbench
              </span>
              <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
              <span className="text-zinc-400">
                {store.auth.authenticated
                  ? `· ${store.auth.user?.email || 'Verified'}`
                  : '· Guest Mode'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              {store.auth.authenticated ? (
                <button
                  type="button"
                  onClick={() => void signOutMaxBlock()}
                  className="inline-flex items-center gap-1.5 min-h-[30px] px-2.5 rounded-[2px] border border-white/15 font-mono text-[11px] text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <LogOut className="size-3" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openUnlockGate({ kind: 'enable-web-search' })}
                  className="min-h-[30px] px-3 rounded-[2px] bg-[#ff4d00] text-[#09090b] font-mono text-[11px] font-bold hover:brightness-110 cursor-pointer"
                >
                  Verify Email ($0)
                </button>
              )}
            </div>
          </div>

          <WorkbenchTabs
            idPrefix="workbench"
            activeTab={store.tab}
            onSelect={(tab) => updateMaxBlockState({ tab })}
            onSearchSelected={() => requestAnimationFrame(() => searchInputRef.current?.focus())}
          />

          {store.tab === 'companion' && <CompanionPanel idPrefix="workbench" />}
          {store.tab === 'research' && <ResearchPanel idPrefix="workbench" />}
          {store.tab === 'search' && (
            <CorpusSearchPanel idPrefix="workbench" inputRef={searchInputRef} />
          )}
        </div>

        <McpPlayground />
      </div>
    </section>
  );
}
