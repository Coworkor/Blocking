import { useRef, type KeyboardEvent } from 'react';
import { Microscope, Search, Sparkles } from 'lucide-react';
import type { DrawerTab } from './maxBlockStore';

const TABS: Array<{ id: DrawerTab; label: string; icon: typeof Sparkles }> = [
  { id: 'companion', label: 'Companion', icon: Sparkles },
  { id: 'research', label: 'Deep Research', icon: Microscope },
  { id: 'search', label: 'Search', icon: Search },
];

export default function WorkbenchTabs({
  activeTab,
  onSelect,
  idPrefix,
  onSearchSelected,
}: {
  activeTab: DrawerTab;
  onSelect: (tab: DrawerTab) => void;
  idPrefix: string;
  onSearchSelected?: () => void;
}) {
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = TABS.length - 1;
    else return;

    e.preventDefault();
    const target = TABS[nextIdx];
    onSelect(target.id);
    if (target.id === 'search') onSearchSelected?.();
    btnRefs.current[nextIdx]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label="Max Block workbench tabs"
      className="flex items-center gap-1 border-b border-white/10 bg-[#0d0d10] px-2 pt-2 overflow-x-auto"
    >
      {TABS.map((t, idx) => {
        const Icon = t.icon;
        const selected = activeTab === t.id;
        return (
          <button
            key={t.id}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            id={`${idPrefix}-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              onSelect(t.id);
              if (t.id === 'search') onSearchSelected?.();
            }}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
              selected
                ? 'border-[#ff4d00] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
}
