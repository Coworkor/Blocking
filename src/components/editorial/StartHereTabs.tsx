import { useState, type KeyboardEvent } from 'react';
import { ArrowRight, Compass, Cpu, ShieldAlert } from 'lucide-react';

export interface LearnTrackItem {
  slug: string;
  track: 'beginner' | 'builder' | 'skeptic';
  stepOrder: number;
  title: string;
  summary: string;
  duration: string;
}

const TRACK_META = [
  {
    id: 'beginner' as const,
    code: '01',
    label: 'Understand AI × Web3',
    pill: 'Curious Path',
    description:
      'Start from zero: why autonomous software needs programmable money and how cryptographic keys actually protect users.',
    image: '/images/track-curious.jpg',
    imageAlt: 'Translucent obsidian and amethyst crystal prism representing core AI and blockchain primitives',
    Icon: Compass,
    iconBg: 'bg-[#7c3aed]/15 text-[#c4b5fd] border-[#7c3aed]/40',
  },
  {
    id: 'builder' as const,
    code: '02',
    label: 'Start building agents',
    pill: 'Builder Path',
    description:
      'Production patterns for ERC-4337 session keys, HTTP 402 micropayments, and choosing between TEEs and ZK-ML.',
    image: '/images/track-builder.jpg',
    imageAlt: 'Isometric anodized titanium circuit vault with cryptographic settlement pipelines',
    Icon: Cpu,
    iconBg: 'bg-[#0284c7]/15 text-[#7dd3fc] border-[#0284c7]/40',
  },
  {
    id: 'skeptic' as const,
    code: '03',
    label: 'Audit hype & tokenomics',
    pill: 'Skeptic Path',
    description:
      'Forensic checklists to expose circular AI DAO governance, FDV unlock overhangs, and subsidized DePIN hardware.',
    image: '/images/track-skeptic.jpg',
    imageAlt: 'Architectural precision lens scanning hollow mirrored tokenomics cubes for structural substance',
    Icon: ShieldAlert,
    iconBg: 'bg-[#ff4d00]/15 text-[#ff7a45] border-[#ff4d00]/40',
  },
];

export default function StartHereTabs({
  guides,
  glossaryCount = 58,
}: {
  guides: LearnTrackItem[];
  glossaryCount?: number;
}) {
  const [active, setActive] = useState<'beginner' | 'builder' | 'skeptic'>('beginner');

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TRACK_META.findIndex((t) => t.id === active);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActive(TRACK_META[(idx + 1) % TRACK_META.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActive(TRACK_META[(idx - 1 + TRACK_META.length) % TRACK_META.length].id);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-center">
        <div
          role="tablist"
          aria-label="Choose your experience level"
          onKeyDown={onKeyDown}
          className="inline-flex border border-control bg-card rounded-[2px]"
        >
          {TRACK_META.map((t, idx) => {
            const isSelected = t.id === active;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`tab-${t.id}`}
                aria-selected={isSelected}
                aria-controls={`panel-${t.id}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => setActive(t.id)}
                className={`px-4 py-2 font-mono text-xs transition-colors cursor-pointer ${
                  idx > 0 ? 'border-s border-grid' : ''
                } ${
                  isSelected ? 'bg-indigo text-white font-semibold' : 'text-secondary hover:text-ink'
                }`}
              >
                {t.code} {t.pill.replace(' Path', '')}
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsed 1px Hairline Track Matrix (Zero Rounded Outer Cards) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 border border-grid divide-y lg:divide-y-0 lg:divide-x divide-grid bg-canvas">
        {TRACK_META.map((track) => {
          const isSelected = track.id === active;
          const Icon = track.Icon;
          const trackGuides = guides
            .filter((g) => g.track === track.id)
            .sort((a, b) => a.stepOrder - b.stepOrder);

          return (
            <div
              key={track.id}
              id={`panel-${track.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${track.id}`}
              onClick={() => setActive(track.id)}
              className={`p-6 flex flex-col justify-between gap-6 transition-colors cursor-pointer border-t-2 ${
                isSelected ? 'border-t-indigo-bright bg-elevated/60' : 'border-t-transparent hover:bg-elevated/35'
              }`}
            >
              <div className="space-y-5">
                <div className="aspect-[16/9] overflow-hidden border border-grid bg-[#0d0d10]">
                  <img
                    src={track.image}
                    alt={track.imageAlt}
                    width="640"
                    height="360"
                    loading="eager"
                    decoding="async"
                    className="w-full h-full object-cover block"
                  />
                </div>

                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`size-8 rounded-[2px] border inline-flex items-center justify-center ${track.iconBg}`}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-wider text-muted font-medium">
                      {track.code} // {track.pill}
                    </span>
                  </div>

                  <h3 className="font-sans text-xl sm:text-2xl font-bold tracking-[-0.025em] text-ink">
                    {track.label}
                  </h3>
                  <p className="text-sm text-secondary leading-relaxed">{track.description}</p>
                </div>

                <ul className="divide-y divide-grid border-y border-grid">
                  {trackGuides.map((g) => (
                    <li key={g.slug}>
                      <a
                        href={`/learn/${g.slug}/`}
                        onClick={(e) => e.stopPropagation()}
                        className="py-2.5 flex items-center justify-between gap-3 group/link hover:text-indigo-ink transition-colors"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-indigo-ink me-2 font-semibold">
                            0{g.stepOrder}
                          </span>
                          <span className="text-sm font-medium text-ink group-hover/link:text-indigo-ink transition-colors">
                            {g.title}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-muted shrink-0">{g.duration}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <a
                  href={`/learn/#${track.id}`}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-2 rounded-[2px] bg-ink text-canvas px-4 py-2 font-mono text-xs font-semibold hover:opacity-90 transition-opacity"
                >
                  <span>Start track</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </a>
                <a
                  href="/glossary/"
                  onClick={(e) => e.stopPropagation()}
                  className="font-mono text-xs text-indigo-ink hover:underline font-medium"
                >
                  {glossaryCount} Terms &rarr;
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
