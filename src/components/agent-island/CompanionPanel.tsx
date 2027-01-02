import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from 'react';
import {
  AlertTriangle,
  Globe,
  RotateCcw,
  Send,
  Square,
  Trash2,
} from 'lucide-react';
import { isSafeMarkdownUrl } from '../../lib/markdown-ast';
import {
  COMPANION_MODES,
  clearConversationThread,
  openUnlockGate,
  registerGuestTurnstileContainer,
  runMaxBlockCompanion,
  stopCompanionStream,
  updateMaxBlockState,
  useMaxBlockStore,
  type CompanionMode,
} from './maxBlockStore';
import RichMarkdown from './RichMarkdown';

export default function CompanionPanel({
  idPrefix,
  compact = false,
}: {
  idPrefix: string;
  compact?: boolean;
}) {
  const store = useMaxBlockStore();
  const [promptInput, setPromptInput] = useState('');
  const [rateLimitSecs, setRateLimitSecs] = useState(0);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const guestBoxRef = useRef<HTMLDivElement | null>(null);
  const lastCompositionEndAt = useRef<number | null>(null);

  useEffect(() => {
    registerGuestTurnstileContainer(guestBoxRef.current);
    return () => {
      registerGuestTurnstileContainer(null);
    };
  }, []);

  useEffect(() => {
    if (!store.rateLimitUntil) {
      setRateLimitSecs(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((store.rateLimitUntil! - Date.now()) / 1000));
      setRateLimitSecs(left);
      if (left <= 0) {
        updateMaxBlockState({ rateLimitUntil: null, lastErrorBanner: '' });
      }
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [store.rateLimitUntil]);

  useEffect(() => {
    if (store.messages.length > 0) {
      threadEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }
  }, [store.messages.length, store.streaming]);

  const handleToggleWebSearch = () => {
    if (!store.auth.authenticated) {
      openUnlockGate({ kind: 'enable-web-search' });
      return;
    }
    updateMaxBlockState({ enableWebSearch: !store.enableWebSearch });
  };

  const handleSubmit = (e?: SyntheticEvent<HTMLFormElement>) => {
    e?.preventDefault();
    const text = promptInput.trim();
    if (!text || store.streaming || rateLimitSecs > 0) return;
    setPromptInput('');
    void runMaxBlockCompanion('ask', text);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // IME-safe check including Safari WebKit bug 165004 via compositionend timeStamp window
      if (e.nativeEvent.isComposing) return;
      if (
        lastCompositionEndAt.current !== null &&
        Math.abs(e.timeStamp - lastCompositionEndAt.current) < 50
      ) {
        return;
      }
      handleSubmit();
    }
  };

  const handleModeClick = (mode: CompanionMode) => {
    if (store.streaming || rateLimitSecs > 0) return;
    void runMaxBlockCompanion(mode);
  };

  return (
    <div
      id={`${idPrefix}-panel-companion`}
      role="tabpanel"
      aria-labelledby={`${idPrefix}-tab-companion`}
      className="flex flex-col flex-1 min-h-0"
    >
      {/* Top Toolbar: Mode Pills + Live Web Toggle + Clear */}
      <div className="px-3 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 bg-[#111114]">
        <div className="flex flex-wrap items-center gap-1.5">
          {COMPANION_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              disabled={store.streaming || rateLimitSecs > 0}
              onClick={() => handleModeClick(m.id)}
              className="min-h-[30px] px-2.5 rounded-[2px] border border-white/15 bg-white/[0.04] hover:bg-white/10 font-mono text-[11px] font-medium text-zinc-200 disabled:opacity-40 cursor-pointer transition-colors"
            >
              {compact ? m.short : m.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleWebSearch}
            aria-pressed={store.enableWebSearch}
            title={
              store.auth.authenticated
                ? 'Toggle Tier 1 OpenAI live web verification'
                : 'Verify your email OTP to enable live web verification'
            }
            className={`inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-[2px] border font-mono text-[11px] font-medium cursor-pointer transition-colors ${
              store.enableWebSearch
                ? 'border-[#38bdf8]/60 bg-[#38bdf8]/15 text-[#7dd3fc]'
                : 'border-white/15 bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Globe className="size-3" aria-hidden="true" />
            <span>Live Web</span>
          </button>

          {store.messages.length > 0 && (
            <button
              type="button"
              onClick={clearConversationThread}
              aria-label="Clear conversation history"
              title="Clear thread"
              className="inline-flex items-center justify-center min-w-[30px] min-h-[30px] px-2 rounded-[2px] border border-white/15 text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Selected Text / Cross-Page Context Banners */}
      {store.selectedText && (
        <div className="px-3 py-2 bg-[#7c3aed]/15 border-b border-[#7c3aed]/30 flex items-center justify-between gap-2 text-[11px] font-mono text-[#ddd6fe]">
          <span className="truncate">Selection: &ldquo;{store.selectedText.slice(0, 90)}&rdquo;</span>
          <button
            type="button"
            onClick={() => updateMaxBlockState({ selectedText: '' })}
            className="text-zinc-300 hover:text-white shrink-0 cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}

      {store.staleContextBanner && (
        <div className="px-3 py-1.5 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-2 font-mono text-[11px] text-zinc-400">
          <span className="truncate">Now viewing: {store.ctx.title}</span>
          <button
            type="button"
            onClick={() => updateMaxBlockState({ staleContextBanner: false })}
            className="text-[#c4b5fd] hover:underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Scoped Rate-Limit Countdown */}
      {rateLimitSecs > 0 && (
        <div
          role="status"
          className="px-3 py-2 bg-amber-500/15 border-b border-amber-500/35 font-mono text-[11px] text-amber-200 flex items-center justify-between gap-2"
        >
          <span>Rate limit pause — retry in {rateLimitSecs}s</span>
        </div>
      )}

      {/* Thread Viewport */}
      <div
        className={`flex-1 overflow-y-auto px-3.5 py-4 space-y-3.5 ${
          compact ? 'max-h-[46dvh]' : 'min-h-[300px] max-h-[54dvh]'
        }`}
      >
        {store.messages.length === 0 ? (
          <div className="py-6 text-center space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-widest text-[#38bdf8]">
              Max Block · Autonomous Companion
            </p>
            <p className="text-sm text-zinc-300 max-w-sm mx-auto leading-relaxed">
              {store.ctx.quip || 'Highlight any paragraph or choose a lens above to dissect claims, audit tokenomics, or compare on-chain architectures.'}
            </p>
          </div>
        ) : (
          store.messages.map((msg) => (
            <div
              key={msg.id}
              className={`space-y-1.5 ${msg.role === 'user' ? 'flex flex-col items-end' : ''}`}
            >
              {msg.role === 'user' ? (
                <div className="max-w-[88%] px-3.5 py-2.5 rounded-sm bg-[#6d28d9]/30 border border-[#7c3aed]/40 text-[13px] text-white leading-relaxed">
                  {msg.content}
                </div>
              ) : (
                <div className="p-3.5 rounded-sm bg-white/[0.04] border border-white/10 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-zinc-400 uppercase tracking-wider">
                    <span>
                      Max Block
                      {msg.provider ? ` · ${msg.provider}` : ''}
                      {msg.interrupted ? ' · Stopped' : ''}
                    </span>
                    {msg.tier && (
                      <span className={msg.tier === 'tier1' ? 'text-[#7dd3fc]' : 'text-zinc-400'}>
                        {msg.tier}
                      </span>
                    )}
                  </div>

                  {/* Honest Degraded Live Web Notice */}
                  {msg.webSearchRequested && msg.webSearchUsed === false && !msg.error && (
                    <div className="p-2 rounded-[2px] border border-amber-500/40 bg-amber-500/10 flex items-start gap-2 font-mono text-[11px] text-amber-200">
                      <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        Live web unavailable — answered from BLOCKING corpus (Tier 2 fallback). Verify recent dates independently.
                      </span>
                    </div>
                  )}

                  {msg.error && (
                    <div className="p-3 rounded-[2px] border border-[#ff4d00]/40 bg-[#ff4d00]/12 space-y-2">
                      <p className="font-mono text-xs text-[#ffb499]">{msg.error.message}</p>
                      {msg.error.retryable && (
                        <button
                          type="button"
                          onClick={() =>
                            void runMaxBlockCompanion(msg.mode || 'ask', msg.retryPrompt, {
                              replaceAssistantId: msg.id,
                            })
                          }
                          className="inline-flex items-center gap-1.5 min-h-[30px] px-3 rounded-[2px] border border-white/25 bg-black/40 hover:bg-white/10 font-mono text-[11px] text-white cursor-pointer"
                        >
                          <RotateCcw className="size-3" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  )}
                  {msg.content ? (
                    <RichMarkdown content={msg.content} />
                  ) : !msg.error ? (
                    store.streaming && !msg.interrupted ? (
                      <p className="font-mono text-xs text-zinc-400 animate-pulse">
                        {store.guestCheckActive
                          ? 'Verifying human session...'
                          : 'Synthesizing analysis...'}
                      </p>
                    ) : (
                      <div className="p-3 rounded-[2px] border border-white/15 bg-black/30 space-y-2">
                        <p className="font-mono text-xs text-zinc-300">
                          Generation stopped before any output.
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            void runMaxBlockCompanion(msg.mode || 'ask', msg.retryPrompt, {
                              replaceAssistantId: msg.id,
                            })
                          }
                          className="inline-flex items-center gap-1.5 min-h-[30px] px-3 rounded-[2px] border border-white/25 bg-black/40 hover:bg-white/10 font-mono text-[11px] text-white cursor-pointer"
                        >
                          <RotateCcw className="size-3" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      </div>
                    )
                  ) : null}

                  {Array.isArray(msg.sources) && msg.sources.length > 0 && (
                    <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                      {msg.sources
                        .filter((s) => isSafeMarkdownUrl(s.url))
                        .slice(0, 5)
                        .map((s) => (
                          <a
                            key={s.url}
                            href={s.url}
                            target="_blank"
                            rel="noopener noreferrer ugc"
                            className="font-mono text-[10px] px-2 py-0.5 rounded-[2px] border border-white/15 bg-black/40 text-[#7dd3fc] hover:border-[#7dd3fc] truncate max-w-[200px]"
                          >
                            {s.title} ↗
                          </a>
                        ))}
                    </div>
                  )}

                  {!store.streaming && Array.isArray(msg.followUps) && msg.followUps.length > 0 && !msg.error && (
                    <div className="pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                      {msg.followUps.map((fq) => (
                        <button
                          key={fq}
                          type="button"
                          disabled={rateLimitSecs > 0}
                          onClick={() => void runMaxBlockCompanion('ask', fq)}
                          className="text-left min-h-[28px] px-2.5 py-1 rounded-[2px] border border-white/15 bg-white/[0.03] hover:bg-white/10 font-mono text-[11px] text-zinc-300 cursor-pointer transition-colors disabled:opacity-40"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={threadEndRef} />
      </div>

      {/* On-Demand Anonymous Turnstile Guest-Pass Slot */}
      <div
        className={`px-3.5 border-t border-white/10 bg-[#0d0d10] ${
          store.guestCheckActive ? 'py-2.5' : 'h-0 overflow-hidden'
        }`}
      >
        {store.guestCheckInteractive && (
          <p className="font-mono text-[11px] text-zinc-300 mb-1.5">
            Quick human check to run anonymous Max Block queries (once per session):
          </p>
        )}
        <div ref={guestBoxRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-white/10 bg-[#0d0d10] space-y-2"
      >
        <div className="flex items-end gap-2">
          <label htmlFor={`${idPrefix}-companion-input`} className="visually-hidden">
            Ask Max Block a question
          </label>
          <textarea
            id={`${idPrefix}-companion-input`}
            rows={compact ? 1 : 2}
            value={promptInput}
            onChange={(e) => setPromptInput(e.target.value)}
            onCompositionEnd={(e) => {
              lastCompositionEndAt.current = e.timeStamp;
            }}
            onKeyDown={handleKeyDown}
            disabled={rateLimitSecs > 0}
            placeholder="Ask Max Block to audit claims, compare protocols, or decode stack..."
            className="flex-1 min-h-[40px] max-h-[120px] px-3 py-2 rounded-[2px] border border-white/20 bg-[#141418] text-base sm:text-sm text-white placeholder:text-zinc-500 outline-none focus:border-[#a78bfa] resize-none"
          />
          {store.streaming ? (
            <button
              type="button"
              onClick={stopCompanionStream}
              aria-label="Stop generation"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-[2px] border border-[#ff4d00]/60 bg-[#ff4d00]/20 text-white font-mono text-xs font-semibold hover:bg-[#ff4d00]/30 cursor-pointer shrink-0"
            >
              <Square className="size-3.5 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!promptInput.trim() || rateLimitSecs > 0}
              aria-label="Send prompt"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-[2px] bg-[#ff4d00] text-[#09090b] font-mono text-xs font-bold hover:brightness-110 disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="size-3.5" aria-hidden="true" />
              <span>Send</span>
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-zinc-400">
          <span>
            {store.auth.authenticated
              ? `Verified · ${store.auth.companionRemaining}/${store.auth.companionLimit} today`
              : `Free guest · ${store.auth.companionRemaining}/${store.auth.companionLimit} left today`}
          </span>
          {!store.auth.authenticated && (
            <button
              type="button"
              onClick={() => openUnlockGate({ kind: 'enable-web-search' })}
              className="text-[#c4b5fd] hover:underline cursor-pointer"
            >
              Verify email for 60/day + Live Web →
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
