import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import {
  Flame,
  Zap,
  Layers,
  Search,
  Sparkles,
  X,
  Send,
  ExternalLink,
  Lock,
  CheckCircle2,
  ArrowUpRight,
  HelpCircle,
  LogOut,
  RefreshCw,
} from 'lucide-react';

type IslandState = 'idle' | 'selection' | 'drawer' | 'gate';
type DrawerTab = 'companion' | 'research';
type CompanionMode = 'roast' | 'alpha' | 'decode' | 'eli5' | 'ask';

interface PageContext {
  title: string;
  url: string;
  excerpt: string;
  kind?: string;
  quip?: string;
}

interface AuthSessionState {
  authenticated: boolean;
  user: { id: string; email: string | null; xHandle: string | null; displayName: string | null } | null;
  companionRemaining: number;
  researchRemaining: number;
  turnstileSiteKey: string;
  telegramUrl: string;
}

interface ResearchBriefResult {
  slug: string;
  query: string;
  topicTag: string;
  verdictBadge: string;
  xSentimentScore: number;
  summaryMd: string;
  keyRisks: string[];
  telemetry?: Record<string, unknown>;
}

function readPageContext(): PageContext {
  try {
    const el = document.getElementById('article-context-payload');
    if (el?.textContent) {
      return JSON.parse(el.textContent) as PageContext;
    }
  } catch {
    // fallback
  }
  return {
    title: document.title || 'BLOCKING',
    url: window.location.href,
    excerpt: (document.querySelector('main')?.textContent || '').trim().slice(0, 4500),
    quip: 'Ask Max Block to roast hype or explain simply.',
  };
}

function isSafeHref(url: string): boolean {
  if (url.startsWith('/')) return true;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInlineRich(str: string): ReactNode[] {
  const out: ReactNode[] = [];
  const linkRe = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let keyIdx = 0;

  while ((m = linkRe.exec(str)) !== null) {
    if (m.index > last) {
      out.push(...renderTextFormatting(str.slice(last, m.index), `seg-${keyIdx++}`));
    }
    const label = m[1];
    const href = m[2];
    if (isSafeHref(href)) {
      out.push(
        <a
          key={`lnk-${keyIdx++}`}
          href={href}
          target={href.startsWith('/') ? undefined : '_blank'}
          rel={href.startsWith('/') ? undefined : 'noopener noreferrer'}
          className="text-[#38BDF8] underline underline-offset-2 hover:opacity-85"
        >
          {label}
        </a>
      );
    } else {
      out.push(label);
    }
    last = m.index + m[0].length;
  }
  if (last < str.length) {
    out.push(...renderTextFormatting(str.slice(last), `seg-${keyIdx++}`));
  }
  return out;
}

function renderTextFormatting(str: string, prefix: string): ReactNode[] {
  const parts = str.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={`${prefix}-${i}`} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={`${prefix}-${i}`} className="italic text-[#D1D5DB]">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={`${prefix}-${i}`} className="font-mono text-xs px-1 py-0.5 bg-white/10 rounded text-[#38BDF8]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function SafeMarkdown({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];

  lines.forEach((line, idx) => {
    const t = line.trim();
    if (!t) {
      blocks.push(<div key={`sp-${idx}`} className="h-1.5" />);
      return;
    }
    if (t.startsWith('## ')) {
      blocks.push(
        <h4 key={`h-${idx}`} className="font-serif text-lg text-[#F4F3EF] mt-3 mb-1">
          {renderInlineRich(t.slice(3))}
        </h4>
      );
      return;
    }
    if (t.startsWith('### ')) {
      blocks.push(
        <h5 key={`h3-${idx}`} className="font-mono text-xs uppercase tracking-wider text-[#38BDF8] mt-2.5 mb-1">
          {renderInlineRich(t.slice(4))}
        </h5>
      );
      return;
    }
    if (t.startsWith('- ') || t.startsWith('* ')) {
      blocks.push(
        <div key={`li-${idx}`} className="flex items-start gap-2 text-sm text-[#E5E7EB] leading-relaxed">
          <span className="text-[#5B6CFA] font-mono mt-0.5">&bull;</span>
          <span>{renderInlineRich(t.slice(2))}</span>
        </div>
      );
      return;
    }
    if (/^\d+\.\s+/.test(t)) {
      const num = t.match(/^(\d+)\./)?.[1] ?? '1';
      blocks.push(
        <div key={`oli-${idx}`} className="flex items-start gap-2 text-sm text-[#E5E7EB] leading-relaxed">
          <span className="text-[#38BDF8] font-mono text-xs mt-0.5 shrink-0">{num}.</span>
          <span>{renderInlineRich(t.replace(/^\d+\.\s+/, ''))}</span>
        </div>
      );
      return;
    }
    blocks.push(
      <p key={`p-${idx}`} className="text-sm text-[#E5E7EB] leading-relaxed">
        {renderInlineRich(t)}
      </p>
    );
  });

  return <div className="space-y-1">{blocks}</div>;
}

function MaxAvatar({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'size-6' : 'size-7';
  return (
    <span
      className={`relative inline-flex ${dim} shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#ff4d00] via-[#7c3aed] to-[#38bdf8] p-[1.5px] shadow-sm`}
      aria-hidden="true"
    >
      <span className="size-full rounded-full bg-[#09090b] flex items-center justify-center">
        <svg viewBox="0 0 20 20" className="size-3.5" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M10 2.5L15.5 10L10 13L4.5 10L10 2.5Z" fill="#a78bfa" />
          <path d="M10 17.5L15.5 11.2L10 14.2L4.5 11.2L10 17.5Z" fill="#38bdf8" />
          <circle cx="10" cy="9.5" r="1.4" fill="#ff4d00" />
        </svg>
      </span>
    </span>
  );
}

export default function DynamicIsland() {
  const [islandState, setIslandState] = useState<IslandState>('idle');
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('companion');
  const [pageCtx, setPageCtx] = useState<PageContext>({
    title: 'BLOCKING',
    url: 'https://blocking.net',
    excerpt: '',
    quip: 'Ask Max Block to roast hype or explain simply.',
  });
  const [selectedText, setSelectedText] = useState('');
  const [promptInput, setPromptInput] = useState('');
  const [streamedReply, setStreamedReply] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [providerBadge, setProviderBadge] = useState('');
  const [staleContextBanner, setStaleContextBanner] = useState(false);

  const [researchQuery, setResearchQuery] = useState('');
  const [forceRefresh, setForceRefresh] = useState(false);
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchResult, setResearchResult] = useState<ResearchBriefResult | null>(null);
  const [researchError, setResearchError] = useState('');

  const [auth, setAuth] = useState<AuthSessionState>({
    authenticated: false,
    user: null,
    companionRemaining: 3,
    researchRemaining: 0,
    turnstileSiteKey: '',
    telegramUrl: 'https://t.me/blocking_net',
  });
  const [emailInput, setEmailInput] = useState('');
  const [xHandleInput, setXHandleInput] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [justUnlocked, setJustUnlocked] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [footerVisible, setFooterVisible] = useState(false);
  const [scrolledDown, setScrolledDown] = useState(false);
  const [idleExpanded, setIdleExpanded] = useState(false);

  // Refs prevent stale closures inside global listeners
  const islandStateRef = useRef<IslandState>(islandState);
  const selectedTextRef = useRef<string>(selectedText);
  const turnstileTokenRef = useRef<string>(turnstileToken);
  const authRef = useRef<AuthSessionState>(auth);
  const pendingCompanionRef = useRef<{ mode: CompanionMode; prompt?: string } | null>(null);
  const pendingResearchRef = useRef<string | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const authLoadedRef = useRef(false);
  const authInFlightRef = useRef(false);

  islandStateRef.current = islandState;
  selectedTextRef.current = selectedText;
  turnstileTokenRef.current = turnstileToken;
  authRef.current = auth;

  const gateDialogRef = useRef<HTMLDialogElement | null>(null);
  const turnstileRef = useRef<HTMLDivElement | null>(null);

  const refreshAuth = async () => {
    if (authInFlightRef.current) return;
    authInFlightRef.current = true;
    try {
      const res = await fetch('/api/auth/me', { credentials: 'include' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        authenticated: boolean;
        user: AuthSessionState['user'];
        quota: { companionRemaining: number; researchRemaining: number };
        turnstileSiteKey: string;
        telegramUrl: string;
      };
      authLoadedRef.current = true;
      setAuth({
        authenticated: data.authenticated,
        user: data.user,
        companionRemaining: data.quota?.companionRemaining ?? 3,
        researchRemaining: data.quota?.researchRemaining ?? 0,
        turnstileSiteKey: data.turnstileSiteKey || '',
        telegramUrl: data.telegramUrl || 'https://t.me/blocking_net',
      });
    } catch {
      // ignore
    } finally {
      authInFlightRef.current = false;
    }
  };

  const resetTurnstile = () => {
    const w = window as unknown as { turnstile?: { reset: (id?: string) => void } };
    if (w.turnstile && turnstileWidgetIdRef.current) {
      try {
        w.turnstile.reset(turnstileWidgetIdRef.current);
      } catch {
        // ignore
      }
    }
    setTurnstileToken('');
  };

  const runCompanion = async (mode: CompanionMode, customPrompt?: string) => {
    const latestCtx = readPageContext();
    setPageCtx(latestCtx);
    setStaleContextBanner(false);
    setDrawerTab('companion');
    setIslandState('drawer');
    setStreaming(true);
    const previousReply = streamedReply;
    setStreamedReply('');
    setProviderBadge('');

    try {
      const res = await fetch('/api/agent/companion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          pageTitle: latestCtx.title,
          pageUrl: latestCtx.url,
          pageExcerpt: latestCtx.excerpt,
          selectedText: selectedTextRef.current || undefined,
          prompt: customPrompt || undefined,
          mode,
          turnstileToken: turnstileTokenRef.current || undefined,
        }),
      });

      if (res.status === 429) {
        setStreaming(false);
        if (previousReply) setStreamedReply(previousReply);
        pendingCompanionRef.current = { mode, prompt: customPrompt };
        setAuth((a) => ({ ...a, companionRemaining: 0 }));
        setJustUnlocked(false);
        setIslandState('gate');
        return;
      }

      if (!res.ok || !res.body) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setStreamedReply(`**Max Block Error:** ${err.error || 'Could not reach edge inference.'}`);
        setStreaming(false);
        return;
      }

      pendingCompanionRef.current = null;
      const remHeader = res.headers.get('x-blocking-remaining');
      const provHeader = res.headers.get('x-blocking-provider');
      if (provHeader) setProviderBadge(provHeader);
      if (remHeader !== null && !authRef.current.authenticated) {
        setAuth((a) => ({ ...a, companionRemaining: Number(remHeader) }));
      }
      if (turnstileTokenRef.current) resetTurnstile();

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          try {
            const parsed = JSON.parse(line.slice(5).trim()) as { token?: string; done?: boolean; provider?: string };
            if (parsed.token) {
              setStreamedReply((prev) => prev + parsed.token);
            }
            if (parsed.provider) setProviderBadge(parsed.provider);
          } catch {
            // ignore
          }
        }
      }
    } catch {
      setStreamedReply('**Connection interrupted.** Retry or verify your edge connection.');
    } finally {
      setStreaming(false);
    }
  };

  useEffect(() => {
    setPageCtx(readPageContext());
    const hasLoginHint = document.cookie
      .split(';')
      .some((part) => part.trim() === 'blocking_logged_in=1');
    if (hasLoginHint) {
      void refreshAuth();
    }

    const onPageLoad = () => {
      const nextCtx = readPageContext();
      setPageCtx(nextCtx);
      setSelectedText('');
      if (islandStateRef.current === 'selection') {
        setIslandState('idle');
      } else if (islandStateRef.current === 'drawer' && streamedReply) {
        setStaleContextBanner(true);
      }
    };

    const onMouseUp = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest('.max-block-island, dialog')) return;
      const sel = window.getSelection()?.toString().trim() || '';
      if (sel.length >= 12 && sel.length <= 1600) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
        setSelectedText(sel);
        if (islandStateRef.current === 'idle') {
          setIslandState('selection');
        }
      }
    };

    const onCustomTrigger = (ev: Event) => {
      const custom = ev as CustomEvent<{ prompt?: string; mode?: CompanionMode; tab?: DrawerTab; query?: string }>;
      if (custom.detail?.tab === 'research') {
        setDrawerTab('research');
        if (custom.detail.query !== undefined) setResearchQuery(custom.detail.query);
        setIslandState('drawer');
        return;
      }
      if (custom.detail?.prompt) {
        void runCompanion(custom.detail.mode || 'ask', custom.detail.prompt);
      } else {
        setIslandState((prev) => (prev === 'drawer' ? 'idle' : 'drawer'));
      }
    };

    const onClickDelegate = (ev: MouseEvent) => {
      const target = (ev.target as HTMLElement | null)?.closest?.('[data-ask-max]') as HTMLElement | null;
      if (target) {
        const q = target.getAttribute('data-ask-max') || 'Give me the 3-line alpha and risks on this page.';
        void runCompanion('ask', q);
        return;
      }
      const researchBtn = (ev.target as HTMLElement | null)?.closest?.('[data-open-research]') as HTMLElement | null;
      if (researchBtn) {
        const topic = researchBtn.getAttribute('data-open-research') || '';
        setDrawerTab('research');
        setResearchQuery(topic);
        setForceRefresh(Boolean(topic));
        setIslandState('drawer');
      }
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        setIslandState((prev) => (prev === 'drawer' ? 'idle' : 'drawer'));
      } else if (ev.key === 'Escape' && (islandStateRef.current === 'drawer' || islandStateRef.current === 'selection')) {
        setIslandState('idle');
      }
    };

    document.addEventListener('astro:page-load', onPageLoad);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('click', onClickDelegate);
    window.addEventListener('blocking:ask-max', onCustomTrigger);
    window.addEventListener('keydown', onKeyDown);

    let footerObs: IntersectionObserver | null = null;
    const attachFooterObserver = () => {
      footerObs?.disconnect();
      const ft = document.getElementById('site-footer');
      if (!ft || typeof IntersectionObserver === 'undefined') return;
      footerObs = new IntersectionObserver(
        (entries) => {
          setFooterVisible(Boolean(entries[0]?.isIntersecting));
        },
        { threshold: 0.02 }
      );
      footerObs.observe(ft);
    };
    const onScroll = () => {
      setScrolledDown(window.scrollY > 120);
    };
    onScroll();
    attachFooterObserver();
    document.addEventListener('astro:page-load', attachFooterObserver);
    window.addEventListener('scroll', onScroll, { passive: true });

    return () => {
      footerObs?.disconnect();
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('astro:page-load', attachFooterObserver);
      document.removeEventListener('astro:page-load', onPageLoad);
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('click', onClickDelegate);
      window.removeEventListener('blocking:ask-max', onCustomTrigger);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Lazy-load session/Turnstile config only when the user opens the drawer or unlock gate
  useEffect(() => {
    if ((islandState === 'drawer' || islandState === 'gate') && !authLoadedRef.current) {
      void refreshAuth();
    }
  }, [islandState]);

  // Native modal <dialog> control + pointer-coordinate light-dismiss fallback for Safari + Turnstile lifecycle
  useEffect(() => {
    const dlg = gateDialogRef.current;
    if (!dlg) return;

    if (islandState === 'gate') {
      if (!dlg.open) dlg.showModal();
      const w = window as unknown as {
        turnstile?: {
          render: (el: HTMLElement, opts: Record<string, unknown>) => string;
          remove?: (id: string) => void;
        };
      };
      if (justUnlocked) {
        if (w.turnstile?.remove && turnstileWidgetIdRef.current) {
          try {
            w.turnstile.remove(turnstileWidgetIdRef.current);
          } catch {
            // ignore
          }
          turnstileWidgetIdRef.current = null;
        }
      } else if (auth.turnstileSiteKey && turnstileRef.current) {
        if (w.turnstile && turnstileRef.current.childElementCount === 0) {
          try {
            turnstileWidgetIdRef.current = w.turnstile.render(turnstileRef.current, {
              sitekey: auth.turnstileSiteKey,
              theme: 'dark',
              size: 'flexible',
              callback: (tok: string) => setTurnstileToken(tok),
            });
          } catch {
            // ignore
          }
        }
      }
    } else {
      const w = window as unknown as {
        turnstile?: { remove?: (id: string) => void };
      };
      if (w.turnstile?.remove && turnstileWidgetIdRef.current) {
        try {
          w.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore
        }
        turnstileWidgetIdRef.current = null;
      }
      if (dlg.open) dlg.close();
    }
  }, [islandState, justUnlocked, auth.turnstileSiteKey]);

  // Pointer-coordinate backdrop dismiss fallback when browser lacks closedby="any"
  useEffect(() => {
    const dlg = gateDialogRef.current;
    if (!dlg || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const outside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) setIslandState('idle');
    };
    dlg.addEventListener('pointerdown', onDown);
    dlg.addEventListener('pointerup', onUp);
    return () => {
      dlg.removeEventListener('pointerdown', onDown);
      dlg.removeEventListener('pointerup', onUp);
    };
  }, []);

  const executeResearch = async (queryStr: string, bypassCache: boolean) => {
    const q = queryStr.trim();
    if (q.length < 3) return;
    if (!authRef.current.authenticated) {
      pendingResearchRef.current = q;
      setJustUnlocked(false);
      setIslandState('gate');
      return;
    }

    setResearchLoading(true);
    setResearchError('');
    try {
      const res = await fetch('/api/agent/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ query: q, forceRefresh: bypassCache }),
      });
      if (res.status === 401) {
        setResearchLoading(false);
        pendingResearchRef.current = q;
        setJustUnlocked(false);
        setIslandState('gate');
        return;
      }
      const data = (await res.json()) as {
        ok: boolean;
        brief?: ResearchBriefResult;
        error?: string;
        researchRemaining?: number;
      };
      if (!res.ok || !data.ok || !data.brief) {
        setResearchError(data.error || 'Research synthesis failed.');
      } else {
        setResearchResult(data.brief);
        setForceRefresh(false);
        pendingResearchRef.current = null;
        if (typeof data.researchRemaining === 'number') {
          setAuth((a) => ({ ...a, researchRemaining: data.researchRemaining! }));
        }
      }
    } catch {
      setResearchError('Network error while contacting Max Block research engine.');
    } finally {
      setResearchLoading(false);
    }
  };

  const handleResearchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await executeResearch(researchQuery, forceRefresh);
  };

  const handleEmailUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!emailInput.trim()) return;
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/auth/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: emailInput.trim(), turnstileToken: turnstileToken || undefined }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setAuthError(data.error || 'Failed to unlock.');
        resetTurnstile();
      } else {
        setJustUnlocked(true);
        resetTurnstile();
        await refreshAuth();
      }
    } catch {
      setAuthError('Network error during unlock.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleXUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!xHandleInput.trim()) return;
    setAuthLoading(true);
    setAuthError('');
    try {
      const res = await fetch('/api/auth/x-connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ handle: xHandleInput.trim(), turnstileToken: turnstileToken || undefined }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setAuthError(data.error || 'Invalid handle.');
        resetTurnstile();
      } else {
        setJustUnlocked(true);
        resetTurnstile();
        await refreshAuth();
      }
    } catch {
      setAuthError('Network error during X connect.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    await refreshAuth();
  };

  const resumeAfterUnlock = () => {
    setJustUnlocked(false);
    if (pendingResearchRef.current) {
      const q = pendingResearchRef.current;
      setDrawerTab('research');
      setResearchQuery(q);
      setIslandState('drawer');
      void executeResearch(q, forceRefresh);
    } else if (pendingCompanionRef.current) {
      const pending = pendingCompanionRef.current;
      void runCompanion(pending.mode, pending.prompt);
    } else {
      setIslandState('drawer');
    }
  };

  const quotaLabel = auth.authenticated
    ? `${auth.user?.displayName || 'Unlocked'} · ${auth.researchRemaining} briefs`
    : auth.companionRemaining > 0
      ? `${auth.companionRemaining} free today`
      : '0 left · Unlock';

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`max-block-island fixed z-50 pointer-events-none flex flex-col transition-all duration-300 ${
          islandState === 'idle'
            ? footerVisible
              ? 'right-4 bottom-20 sm:right-5 sm:bottom-20 items-end'
              : 'right-4 bottom-4 sm:right-5 sm:bottom-5 items-end'
            : 'inset-x-0 bottom-0 items-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
        }`}
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {islandState === 'idle' && (
            <motion.div
              key="idle"
              layout
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.8 }}
              onMouseEnter={() => setIdleExpanded(true)}
              onMouseLeave={() => setIdleExpanded(false)}
              className="pointer-events-auto flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[42px] rounded-full bg-[#0d0d10]/95 backdrop-blur-xl text-white border border-[#3f3f46] shadow-[0_16px_42px_-8px_rgba(0,0,0,0.85)] max-w-[calc(100dvw-1.5rem)]"
            >
              <button
                type="button"
                onClick={() => setIslandState('drawer')}
                className="flex items-center gap-2 min-h-[30px] ps-0.5 pe-1 rounded-full hover:bg-white/5 cursor-pointer text-start"
              >
                <MaxAvatar size="sm" />
                <span className="font-mono text-xs font-semibold tracking-tight whitespace-nowrap">
                  <span className="sm:hidden">Max</span>
                  <span className="hidden sm:inline">Max Block</span>
                </span>
                <span className="hidden sm:inline font-mono text-[11px] text-[#a1a1aa] border-s border-[#27272a] ps-2 whitespace-nowrap">
                  {auth.authenticated ? `${auth.researchRemaining} briefs` : `${auth.companionRemaining}/3`}
                </span>
              </button>

              {(!scrolledDown && !footerVisible || idleExpanded) && (
                <div className="hidden sm:flex items-center gap-1 border-s border-[#27272a] ps-1.5">
                  <button
                    type="button"
                    onClick={() => runCompanion('roast')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[28px] rounded-full text-[11px] font-mono bg-[#ff4d00]/18 text-[#ffb394] hover:bg-[#ff4d00]/30 cursor-pointer transition-colors"
                  >
                    <Flame className="size-3" aria-hidden="true" />
                    <span>Roast</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runCompanion('eli5')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[28px] rounded-full text-[11px] font-mono bg-[#7c3aed]/25 text-[#ddd6fe] hover:bg-[#7c3aed]/40 cursor-pointer transition-colors"
                  >
                    <HelpCircle className="size-3" aria-hidden="true" />
                    <span>ELI5</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerTab('research');
                      setIslandState('drawer');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 min-h-[28px] rounded-full text-[11px] font-mono bg-white/10 text-white hover:bg-white/20 cursor-pointer transition-colors"
                  >
                    <Search className="size-3" aria-hidden="true" />
                    <span>Research</span>
                  </button>
                </div>
              )}
            </motion.div>
          )}

          {islandState === 'selection' && (
            <motion.div
              key="selection"
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28, mass: 0.9 }}
              className="pointer-events-auto w-[min(500px,calc(100dvw-1.5rem))] rounded-[4px] bg-[#111114] text-white border border-[#5B6CFA]/60 p-3.5 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.85)]"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="font-mono text-[11px] text-[#38BDF8] flex items-center gap-1.5">
                  <Sparkles className="size-3.5" aria-hidden="true" />
                  <span>PASSAGE SELECTED · MAX BLOCK</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedText('');
                    setIslandState('idle');
                  }}
                  aria-label="Dismiss selection helper"
                  className="size-8 inline-flex items-center justify-center rounded-[2px] hover:bg-white/10 text-[#9CA3AF] cursor-pointer"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
              <p className="font-mono text-xs text-[#D1D5DB] line-clamp-2 border-s-2 border-[#5B6CFA] ps-2.5 mb-3">
                &ldquo;{selectedText}&rdquo;
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => runCompanion('eli5')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-[2px] bg-[#38BDF8]/20 text-[#BAE6FD] font-mono text-xs hover:bg-[#38BDF8]/30 cursor-pointer"
                >
                  <HelpCircle className="size-3.5" aria-hidden="true" />
                  <span>Explain Simply</span>
                </button>
                <button
                  type="button"
                  onClick={() => runCompanion('roast')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-[2px] bg-[#E03E2D]/20 text-[#FCA5A5] font-mono text-xs hover:bg-[#E03E2D]/35 cursor-pointer"
                >
                  <Flame className="size-3.5" aria-hidden="true" />
                  <span>Roast Hype</span>
                </button>
                <button
                  type="button"
                  onClick={() => runCompanion('alpha')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-[2px] bg-[#5B6CFA]/30 text-white font-mono text-xs hover:bg-[#5B6CFA]/45 cursor-pointer"
                >
                  <Zap className="size-3.5" aria-hidden="true" />
                  <span>3-Line Alpha</span>
                </button>
                <button
                  type="button"
                  onClick={() => runCompanion('decode')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-[2px] bg-white/10 text-[#F4F3EF] font-mono text-xs hover:bg-white/20 cursor-pointer"
                >
                  <Layers className="size-3.5" aria-hidden="true" />
                  <span>Decode Stack</span>
                </button>
              </div>
            </motion.div>
          )}

          {islandState === 'drawer' && (
            <motion.section
              key="drawer"
              aria-label="Max Block AI Workbench"
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 320, damping: 30, mass: 1.0 }}
              className="pointer-events-auto w-[min(620px,calc(100dvw-1rem))] max-h-[82svh] flex flex-col rounded-[4px] bg-[#111114] text-white border border-[#35353b] shadow-[0_28px_70px_-12px_rgba(0,0,0,0.9)] overflow-hidden"
            >
              <header className="px-4 py-3 border-b border-[#27272a] flex items-center justify-between gap-2 bg-[#09090b]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <MaxAvatar size="sm" />
                  <span className="font-mono text-xs font-bold tracking-wide">MAX BLOCK</span>
                  <span className="font-mono text-[11px] px-2 py-0.5 rounded-[2px] bg-white/10 text-[#D1D5DB] truncate">
                    {quotaLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {auth.authenticated ? (
                    <button
                      type="button"
                      onClick={handleSignOut}
                      aria-label="Sign out"
                      title="Sign out"
                      className="size-8 inline-flex items-center justify-center rounded-[2px] hover:bg-white/10 text-[#9CA3AF] cursor-pointer"
                    >
                      <LogOut className="size-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setJustUnlocked(false);
                        setIslandState('gate');
                      }}
                      className="font-mono text-[11px] px-2.5 py-1 rounded-[2px] bg-[#4F46E5] text-white hover:opacity-90 cursor-pointer"
                    >
                      Unlock Free
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIslandState('idle')}
                    aria-label="Collapse Max Block workbench"
                    className="size-9 inline-flex items-center justify-center rounded-[2px] hover:bg-white/10 text-[#9CA3AF] cursor-pointer"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </div>
              </header>

              <div className="grid grid-cols-2 border-b border-[#22252F] bg-[#0A0B0E]">
                <button
                  type="button"
                  onClick={() => setDrawerTab('companion')}
                  className={`py-2.5 font-mono text-xs font-semibold cursor-pointer border-b-2 transition-colors ${
                    drawerTab === 'companion'
                      ? 'border-[#5B6CFA] text-white bg-[#12141A]'
                      : 'border-transparent text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  Page Companion
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('research')}
                  className={`py-2.5 font-mono text-xs font-semibold cursor-pointer border-b-2 transition-colors ${
                    drawerTab === 'research'
                      ? 'border-[#38BDF8] text-white bg-[#12141A]'
                      : 'border-transparent text-[#9CA3AF] hover:text-white'
                  }`}
                >
                  Deep Research Brief
                </button>
              </div>

              {drawerTab === 'companion' ? (
                <div className="flex flex-col flex-1 min-h-0">
                  <div className="px-4 py-2.5 border-b border-[#27272a] flex flex-wrap items-center gap-1.5 bg-[#111114]">
                    <button
                      type="button"
                      onClick={() => runCompanion('roast')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#E03E2D]/20 text-[#FCA5A5] font-mono text-[11px] hover:bg-[#E03E2D]/35 cursor-pointer"
                    >
                      <Flame className="size-3" aria-hidden="true" />
                      <span>Roast the Hype</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runCompanion('alpha')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-[#5B6CFA]/25 text-[#C7D2FE] font-mono text-[11px] hover:bg-[#5B6CFA]/40 cursor-pointer"
                    >
                      <Zap className="size-3" aria-hidden="true" />
                      <span>3-Line Alpha</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runCompanion('decode')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-white/10 text-[#F4F3EF] font-mono text-[11px] hover:bg-white/20 cursor-pointer"
                    >
                      <Layers className="size-3" aria-hidden="true" />
                      <span>Decode Stack</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runCompanion('eli5')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[2px] bg-white/10 text-[#F4F3EF] font-mono text-[11px] hover:bg-white/20 cursor-pointer"
                    >
                      <HelpCircle className="size-3" aria-hidden="true" />
                      <span>Explain Like I&apos;m 5</span>
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-4 space-y-3 overscroll-contain min-h-[160px] max-h-[42svh]">
                    <div className="text-xs font-mono text-[#9CA3AF] flex items-center justify-between gap-2">
                      <span className="truncate">Context: {pageCtx.title}</span>
                      {providerBadge && (
                        <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded-[2px] bg-white/5 text-[#38BDF8]">
                          {providerBadge}
                        </span>
                      )}
                    </div>

                    {staleContextBanner && (
                      <div className="p-2.5 rounded-[2px] bg-[#5B6CFA]/15 border border-[#5B6CFA]/40 flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#C7D2FE]">New page loaded. Refresh synthesis for this article?</span>
                        <button
                          type="button"
                          onClick={() => runCompanion('alpha')}
                          className="px-2.5 py-1 rounded-[2px] bg-[#4F46E5] text-white font-mono text-[11px] cursor-pointer shrink-0"
                        >
                          Summarize Page
                        </button>
                      </div>
                    )}

                    {streamedReply ? (
                      <div className="py-2 border-t border-[#27272a]">
                        <SafeMarkdown text={streamedReply} />
                      </div>
                    ) : (
                      <div className="p-3.5 rounded-[2px] bg-[#09090b] border border-dashed border-[#27272a] text-sm text-[#9CA3AF]">
                        Tap any mode above—including <strong className="text-white">Explain Like I&apos;m 5</strong>—or highlight a passage in an article for instant inline dissection.
                      </div>
                    )}

                    {streaming && (
                      <p className="font-mono text-xs text-[#38BDF8] animate-pulse">
                        Max Block is synthesizing...
                      </p>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!promptInput.trim() || streaming) return;
                      const q = promptInput.trim();
                      setPromptInput('');
                      void runCompanion('ask', q);
                    }}
                    className="p-3 border-t border-[#22252F] bg-[#0A0B0E] flex items-end gap-2"
                  >
                    <label htmlFor="max-block-prompt" className="visually-hidden">
                      Ask Max Block a question
                    </label>
                    <textarea
                      id="max-block-prompt"
                      rows={1}
                      value={promptInput}
                      onChange={(e) => setPromptInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          if (promptInput.trim() && !streaming) {
                            const q = promptInput.trim();
                            setPromptInput('');
                            void runCompanion('ask', q);
                          }
                        }
                      }}
                      placeholder="Ask Max Block anything in plain English or technical depth..."
                      className="flex-1 resize-none rounded-[2px] bg-[#111114] border border-[#27272a] focus:border-[#5B6CFA] px-3 py-2 text-base sm:text-sm text-[#F4F3EF] placeholder:text-[#9CA3AF] outline-none"
                    />
                      <button
                        type="submit"
                        disabled={streaming || !promptInput.trim()}
                        aria-label="Send question to Max Block"
                        className="size-10 shrink-0 inline-flex items-center justify-center rounded-[2px] bg-[#ff4d00] text-white disabled:opacity-40 cursor-pointer hover:brightness-110 transition-all"
                      >
                      <Send className="size-4" aria-hidden="true" />
                    </button>
                  </form>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto p-4 space-y-4 overscroll-contain max-h-[60svh]">
                  {!auth.authenticated ? (
                    <div className="p-4 rounded-[2px] bg-[#09090b] border border-[#5B6CFA]/40 space-y-3">
                      <div className="flex items-center gap-2 font-mono text-xs text-[#38BDF8]">
                        <Lock className="size-3.5" aria-hidden="true" />
                        <span>DEEP RESEARCH WORKBENCH</span>
                      </div>
                      <p className="font-sans font-bold text-xl tracking-tight text-white">
                        Run live CoinGecko/DeFiLlama + AI diligence on any AI or crypto project.
                      </p>
                      <p className="text-xs text-[#9CA3AF] leading-relaxed">
                        Free for registered readers (5 briefs/day + unlimited companion reads).
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setJustUnlocked(false);
                          setIslandState('gate');
                        }}
                        className="w-full min-h-[42px] rounded-[2px] bg-[#4F46E5] text-white font-mono text-xs font-semibold hover:opacity-90 cursor-pointer"
                      >
                        Unlock Free in 10 Seconds &rarr;
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleResearchSubmit} className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label htmlFor="deep-research-input" className="font-mono text-[11px] uppercase tracking-wider text-[#9CA3AF]">
                          Topic, Token, or Protocol ({auth.researchRemaining} briefs left)
                        </label>
                        <label className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#9CA3AF] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={forceRefresh}
                            onChange={(e) => setForceRefresh(e.target.checked)}
                            className="accent-[#38BDF8]"
                          />
                          <RefreshCw className="size-3" aria-hidden="true" />
                          <span>Fresh run</span>
                        </label>
                      </div>
                      <div className="flex gap-2">
                        <input
                          id="deep-research-input"
                          type="text"
                          value={researchQuery}
                          onChange={(e) => setResearchQuery(e.target.value)}
                          placeholder="e.g. Bittensor, EigenLayer, or HTTP 402"
                          className="flex-1 min-h-[42px] rounded-[2px] bg-[#09090b] border border-[#27272a] focus:border-[#38BDF8] px-3 text-base sm:text-sm text-white placeholder:text-[#9CA3AF] outline-none"
                        />
                        <button
                          type="submit"
                          disabled={researchLoading || researchQuery.trim().length < 3}
                          className="px-4 min-h-[42px] rounded-[2px] bg-[#38BDF8] text-[#09090b] font-mono text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0"
                        >
                          {researchLoading ? 'Running...' : 'Synthesize'}
                        </button>
                      </div>
                      {researchError && (
                        <div className="font-mono text-xs text-[#FCA5A5] space-y-1">
                          <p>{researchError}</p>
                          <a href={auth.telegramUrl} target="_blank" rel="noopener noreferrer" className="text-[#38BDF8] underline inline-block">
                            Request live topic in @blocking_net &rarr;
                          </a>
                        </div>
                      )}
                    </form>
                  )}

                  {researchResult && (
                    <div className="pt-3 border-t border-[#27272a] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded-[2px] bg-[#E03E2D]/20 text-[#FCA5A5] border border-[#E03E2D]/50 font-bold">
                          {researchResult.verdictBadge}
                        </span>
                        <span className="font-mono text-xs text-[#38BDF8] tabular-nums">
                          Sentiment Est: {researchResult.xSentimentScore}/100
                        </span>
                      </div>
                      {researchResult.keyRisks?.length > 0 && (
                        <div className="p-2.5 rounded-[2px] bg-[#E03E2D]/10 border border-[#E03E2D]/30 space-y-1">
                          <p className="font-mono text-[10px] uppercase tracking-wider text-[#FCA5A5] font-bold">
                            Key Risks
                          </p>
                          <ul className="list-disc ps-4 text-xs text-[#E5E7EB] space-y-0.5">
                            {researchResult.keyRisks.map((rk, i) => (
                              <li key={i}>{rk}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <SafeMarkdown text={researchResult.summaryMd} />
                      <div className="pt-3 border-t border-[#27272a] flex flex-wrap items-center justify-between gap-2">
                        <a
                          href={`/briefs/${researchResult.slug}`}
                          className="inline-flex items-center gap-1.5 font-mono text-xs text-[#38BDF8] hover:underline font-semibold"
                        >
                          <span>Open Permanent Brief Page</span>
                          <ExternalLink className="size-3.5" aria-hidden="true" />
                        </a>
                        <a
                          href={`https://x.com/intent/tweet?text=${encodeURIComponent(`📊 Research Brief: ${researchResult.query.slice(0, 90)}\n\nVerdict: ${researchResult.verdictBadge} (${researchResult.xSentimentScore}/100)\n\nFull brief on BLOCKING 👇`)}&url=${encodeURIComponent(`https://blocking.net/briefs/${researchResult.slug}`)}&via=blocking_net`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[2px] bg-white/10 text-xs font-mono text-white hover:bg-white/20"
                        >
                          <span>Share on X</span>
                          <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      {/* State 4: Progressive Unlock Gate Native Modal <dialog> placed OUTSIDE pointer-events-none */}
      <dialog
        ref={gateDialogRef}
        closedby="any"
        aria-labelledby="gate-dialog-title"
        onClose={() => {
          if (islandState === 'gate') setIslandState('idle');
        }}
        className="max-block-island pointer-events-auto m-auto w-[min(450px,calc(100dvw-1.5rem))] rounded-[4px] bg-[#111114] text-white border border-[#35353b] p-0 shadow-2xl"
      >
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 border border-[#E03E2D] text-[#FCA5A5] bg-[#E03E2D]/15 rounded-[2px]">
                {justUnlocked ? '✓ UNLOCKED · UNLIMITED MAX' : 'MAX BLOCK ACCESS'}
              </span>
              <h2 id="gate-dialog-title" className="font-sans font-bold text-2xl sm:text-3xl tracking-tight text-white mt-2 leading-tight">
                {justUnlocked
                  ? 'Get the Roasts before X does.'
                  : auth.companionRemaining === 0
                    ? "Keep Max Block unlocked — free."
                    : 'Unlock Max Block + Deep Research.'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setIslandState('idle')}
              aria-label="Return to article"
              className="size-9 inline-flex items-center justify-center rounded-[2px] hover:bg-white/10 text-[#9CA3AF] cursor-pointer shrink-0"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>

          {justUnlocked ? (
            <div key="unlocked-panel" className="space-y-4">
              <div className="p-4 rounded-[2px] bg-[#09090b] border border-[#38BDF8]/40 space-y-2">
                <div className="flex items-center gap-2 text-[#38BDF8] font-mono text-xs font-semibold">
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                  <span>Companion Unlocked + 5 Daily Briefs Active</span>
                </div>
                <p className="text-sm text-[#D1D5DB] leading-relaxed">
                  Join <strong className="text-white">@blocking_net</strong> on Telegram for breaking AI &times; crypto teardowns, live cartoon drops, and community alpha.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <a
                  href={auth.telegramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-[2px] bg-[#38BDF8] text-[#09090b] font-mono text-xs font-bold hover:opacity-90 whitespace-nowrap"
                >
                  <span>Join @blocking_net &rarr;</span>
                </a>
                <button
                  type="button"
                  onClick={resumeAfterUnlock}
                  className="min-h-[44px] px-4 rounded-[2px] border border-[#27272a] text-xs font-mono text-[#D1D5DB] hover:bg-white/5 cursor-pointer whitespace-nowrap"
                >
                  {pendingCompanionRef.current || pendingResearchRef.current ? 'Resume Query →' : 'Open Max Block'}
                </button>
              </div>
            </div>
          ) : (
            <div key="gate-form-panel" className="space-y-4">
              <p className="text-sm text-[#D1D5DB] leading-relaxed">
                Unlock <strong className="text-white">Max Block</strong> for ongoing daily teardowns, 5 Deep Research briefs/day, and the 07:00 UTC BLOCKING Briefing.
              </p>

              <form onSubmit={handleEmailUnlock} className="space-y-2.5">
                <label htmlFor="unlock-email" className="visually-hidden">
                  Email address
                </label>
                <input
                  id="unlock-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full min-h-[44px] rounded-[2px] bg-[#09090b] border border-[#62687A] focus:border-[#5B6CFA] px-3.5 text-base text-white placeholder:text-[#9CA3AF] outline-none"
                />
                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full min-h-[44px] rounded-[2px] bg-[#4F46E5] text-white font-mono text-xs font-bold hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {authLoading ? 'Unlocking...' : 'Unlock Unlimited Free'}
                </button>
                <p className="text-[11px] text-[#9CA3AF] text-center">
                  Includes the BLOCKING Signal Briefing. Unsubscribe anytime.
                </p>
              </form>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#27272a]" />
                <span className="shrink mx-3 font-mono text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                  or continue with X handle
                </span>
                <div className="flex-grow border-t border-[#27272a]" />
              </div>

              <form onSubmit={handleXUnlock} className="flex gap-2">
                <label htmlFor="unlock-x" className="visually-hidden">
                  Your X handle
                </label>
                <input
                  id="unlock-x"
                  type="text"
                  value={xHandleInput}
                  onChange={(e) => setXHandleInput(e.target.value)}
                  placeholder="@your_x_handle"
                  className="flex-1 min-h-[42px] rounded-[2px] bg-[#09090b] border border-[#27272a] focus:border-[#38BDF8] px-3 text-base sm:text-sm text-white placeholder:text-[#9CA3AF] outline-none"
                />
                <button
                  type="submit"
                  disabled={authLoading || !xHandleInput.trim()}
                  className="px-4 min-h-[42px] rounded-[2px] border border-[#62687A] bg-transparent text-white font-mono text-xs font-semibold hover:bg-white/10 disabled:opacity-40 cursor-pointer shrink-0"
                >
                  Use Handle
                </button>
              </form>

              {authError && (
                <p role="alert" className="font-mono text-xs text-[#FCA5A5]">
                  {authError}
                </p>
              )}

              <div className="w-full overflow-hidden rounded-[2px] flex justify-center empty:hidden">
                <div ref={turnstileRef} />
              </div>

              <div className="pt-2 border-t border-[#22252F] flex items-center justify-between text-xs text-[#9CA3AF]">
                <span>Instant handle session · No X posting</span>
                <button
                  type="button"
                  onClick={() => setIslandState('idle')}
                  className="font-mono underline hover:text-white cursor-pointer"
                >
                  Return to article
                </button>
              </div>
            </div>
          )}
        </div>
      </dialog>
    </MotionConfig>
  );
}
