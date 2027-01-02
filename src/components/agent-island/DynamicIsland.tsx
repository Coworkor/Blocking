import { useEffect, useRef, useState } from 'react';
import { LogOut, Search, X } from 'lucide-react';
import BrandMark from '../BrandMark';
import CompanionPanel from './CompanionPanel';
import CorpusSearchPanel from './CorpusSearchPanel';
import ResearchPanel from './ResearchPanel';
import UnlockGateDialog from './UnlockGateDialog';
import WorkbenchTabs from './WorkbenchTabs';
import {
  hasSessionHintCookie,
  hydrateMaxBlockClient,
  isEmbeddedSurfaceActive,
  openMaxBlock,
  refreshMaxBlockAuth,
  signOutMaxBlock,
  syncDomContext,
  updateMaxBlockState,
  useMaxBlockStore,
  type OpenMaxBlockIntent,
} from './maxBlockStore';

export default function DynamicIsland() {
  const store = useMaxBlockStore();
  const [onAgentPage, setOnAgentPage] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const drawerHeadingRef = useRef<HTMLButtonElement | null>(null);
  const lastOpenerRef = useRef<HTMLElement | null>(null);

  // Single mount bootstrap + replay any early queued trigger clicked before client:idle hydrated
  useEffect(() => {
    hydrateMaxBlockClient();
    const checkRoute = () => {
      setOnAgentPage(window.location.pathname.replace(/\/+$/, '') === '/agent');
    };
    checkRoute();

    if (hasSessionHintCookie()) {
      void refreshMaxBlockAuth();
    }

    const win = window as unknown as {
      __blockingIslandReady?: boolean;
      __blockingQueuedIntent?: OpenMaxBlockIntent;
    };
    win.__blockingIslandReady = true;
    if (win.__blockingQueuedIntent) {
      const queued = win.__blockingQueuedIntent;
      delete win.__blockingQueuedIntent;
      openMaxBlock(queued);
    }

    const onPageLoad = () => {
      checkRoute();
      syncDomContext();
    };

    const onClickDelegate = (ev: MouseEvent) => {
      const target = ev.target instanceof Element ? ev.target : null;
      if (!target) return;

      const askBtn = target.closest<HTMLElement>('[data-ask-max]');
      if (askBtn) {
        ev.preventDefault();
        lastOpenerRef.current = askBtn;
        openMaxBlock({
          kind: 'companion',
          mode: 'ask',
          prompt: askBtn.dataset.askMax || '',
        });
        return;
      }

      const researchBtn = target.closest<HTMLElement>('[data-open-research]');
      if (researchBtn) {
        ev.preventDefault();
        lastOpenerRef.current = researchBtn;
        openMaxBlock({
          kind: 'research',
          query: researchBtn.dataset.openResearch || '',
          forceRefresh: researchBtn.dataset.forceRefresh === 'true',
        });
      }
    };

    const onCustomTrigger = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        tab?: 'companion' | 'research' | 'search';
        prompt?: string;
        query?: string;
        forceRefresh?: boolean;
        autoRun?: boolean;
      }>).detail;
      if (!detail) return;
      if (detail.tab === 'search') {
        openMaxBlock({ kind: 'search', query: detail.query });
      } else if (detail.tab === 'research') {
        openMaxBlock({
          kind: 'research',
          query: detail.query,
          forceRefresh: detail.forceRefresh,
        });
      } else if (detail.prompt) {
        openMaxBlock({ kind: 'companion', prompt: detail.prompt, autoRun: detail.autoRun });
      } else {
        openMaxBlock({ kind: 'drawer', tab: detail.tab ?? 'companion' });
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        openMaxBlock({ kind: 'search' });
        requestAnimationFrame(() => searchInputRef.current?.focus());
        return;
      }
      if (ev.key === 'Escape') {
        // Never collapse drawer when the native Unlock Gate <dialog> is handling Escape
        const dlg = document.getElementById('max-block-unlock-dialog') as HTMLDialogElement | null;
        if (dlg?.open) return;
        updateMaxBlockState({ islandState: 'idle', selectedText: '' });
        requestAnimationFrame(() => lastOpenerRef.current?.focus());
      }
    };

    const onMouseUp = () => {
      if (isEmbeddedSurfaceActive()) return;
      const sel = window.getSelection();
      const text = sel?.toString().trim() || '';
      if (text.length >= 16 && text.length <= 1200) {
        const anchorNode = sel?.anchorNode;
        if (anchorNode instanceof Element && anchorNode.closest('#max-block-persist-shell')) return;
        if (anchorNode?.parentElement?.closest('#max-block-persist-shell')) return;
        updateMaxBlockState({ selectedText: text, islandState: 'selection' });
      }
    };

    document.addEventListener('astro:page-load', onPageLoad);
    document.addEventListener('click', onClickDelegate);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blocking:ask-max', onCustomTrigger);

    return () => {
      document.removeEventListener('astro:page-load', onPageLoad);
      document.removeEventListener('click', onClickDelegate);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blocking:ask-max', onCustomTrigger);
    };
  }, []);

  // Move focus into drawer when opened (unless Search tab handles its own input focus)
  useEffect(() => {
    if (store.islandState === 'drawer' && !onAgentPage) {
      requestAnimationFrame(() => {
        if (store.tab === 'search') searchInputRef.current?.focus();
        else drawerHeadingRef.current?.focus();
      });
    }
  }, [store.islandState, store.tab, onAgentPage]);

  const handleCloseDrawer = () => {
    updateMaxBlockState({ islandState: 'idle' });
    requestAnimationFrame(() => lastOpenerRef.current?.focus());
  };

  return (
    <>
      {!onAgentPage && (
        <div className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-50 w-[min(94vw,640px)] flex flex-col items-center pointer-events-none">
          {store.islandState === 'drawer' ? (
            <section
              aria-label="Max Block AI workbench"
              className="island-surface pointer-events-auto w-full max-h-[84dvh] flex flex-col rounded-[2px] border border-control bg-island/96 backdrop-blur-xl shadow-[0_28px_64px_-12px_rgba(0,0,0,0.88)] overflow-hidden text-zinc-100"
            >
              <header className="px-3.5 py-2.5 border-b border-grid bg-elevated flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <BrandMark size={16} accent="var(--accent-eth-cyan, #38bdf8)" className="shrink-0 text-[#fafafa]" />
                  <span className="font-mono text-xs font-bold uppercase tracking-wider text-white truncate">
                    Max Block
                  </span>
                  {store.auth.authenticated && (
                    <span className="hidden sm:inline font-mono text-[10px] text-emerald-300 truncate">
                      {store.auth.user?.email || 'Verified'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {store.auth.authenticated && (
                    <button
                      type="button"
                      onClick={() => void signOutMaxBlock()}
                      aria-label="Sign out"
                      title="Sign out"
                      className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-[2px] border border-control text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                    >
                      <LogOut className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    ref={drawerHeadingRef}
                    type="button"
                    onClick={handleCloseDrawer}
                    aria-label="Close Max Block drawer"
                    className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] rounded-[2px] border border-control text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </header>

              <WorkbenchTabs
                idPrefix="island"
                activeTab={store.tab}
                onSelect={(tab) => updateMaxBlockState({ tab })}
                onSearchSelected={() => requestAnimationFrame(() => searchInputRef.current?.focus())}
              />

              {store.tab === 'companion' && <CompanionPanel idPrefix="island" compact />}
              {store.tab === 'research' && <ResearchPanel idPrefix="island" compact />}
              {store.tab === 'search' && (
                <CorpusSearchPanel idPrefix="island" compact inputRef={searchInputRef} />
              )}
            </section>
          ) : store.islandState === 'selection' && store.selectedText ? (
            <div className="island-surface command-dock pointer-events-auto flex items-center gap-1.5 p-1.5 border-[#7c3aed]/70">
              <button
                type="button"
                onClick={() => openMaxBlock({ kind: 'companion', mode: 'roast', autoRun: true })}
                className="min-h-[34px] px-3.5 rounded-[2px] bg-[#ff4d00] text-[#09090b] font-mono text-xs font-bold uppercase tracking-wider cursor-pointer hover:brightness-110 transition-all"
              >
                Roast Selection
              </button>
              <button
                type="button"
                onClick={() => openMaxBlock({ kind: 'companion', mode: 'eli5', autoRun: true })}
                className="min-h-[34px] px-3 rounded-[2px] border border-white/20 text-zinc-200 font-mono text-xs hover:bg-white/10 cursor-pointer transition-colors"
              >
                ELI5
              </button>
              <button
                type="button"
                onClick={() => updateMaxBlockState({ islandState: 'idle', selectedText: '' })}
                aria-label="Dismiss selection bar"
                className="inline-flex items-center justify-center min-w-[32px] min-h-[34px] rounded-[2px] text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="island-surface command-dock pointer-events-auto flex items-center gap-1 p-1.5">
              <button
                type="button"
                onClick={(e) => {
                  lastOpenerRef.current = e.currentTarget;
                  openMaxBlock({ kind: 'drawer', tab: 'companion' });
                }}
                className="inline-flex items-center gap-2 min-h-[36px] px-3.5 rounded-[2px] hover:bg-white/10 text-white font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer transition-colors"
              >
                <BrandMark size={15} accent="var(--accent-eth-cyan, #38bdf8)" className="shrink-0 text-[#fafafa]" />
                <span>Ask Max Block</span>
                <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
              </button>
              <span className="h-4 w-px bg-white/15" aria-hidden="true" />
              <button
                type="button"
                onClick={(e) => {
                  lastOpenerRef.current = e.currentTarget;
                  openMaxBlock({ kind: 'search' });
                }}
                aria-label="Search BLOCKING corpus (Command K)"
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-[2px] hover:bg-white/10 text-zinc-300 hover:text-white font-mono text-xs cursor-pointer transition-colors"
              >
                <Search className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Search</span>
                <kbd className="hidden sm:inline px-1.5 py-0.5 text-[10px] rounded-[2px] border border-white/18 bg-white/[0.04] text-zinc-300">
                  ⌘K
                </kbd>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Single persistent Turnstile/OTP dialog shared across the entire site including /agent/ */}
      <UnlockGateDialog />
    </>
  );
}
