import { useSyncExternalStore } from 'react';
import type {
  AuthMeDto,
  PublicBriefDto,
  ResearchSseEvent,
  CompanionSseChunk,
} from '../../lib/api-contracts';
import { executeGuestPassTurnstile, getDomTurnstileSiteKey } from './turnstile';

export type IslandState = 'idle' | 'footer' | 'selection' | 'drawer';
export type DrawerTab = 'companion' | 'research' | 'search';
export type CompanionMode = 'roast' | 'alpha' | 'decode' | 'eli5' | 'ask';
export type SearchFilterType = 'all' | 'report' | 'learn' | 'glossary' | 'roast' | 'brief';

export interface ArticleContext {
  title: string;
  url: string;
  excerpt: string;
  kind?: string;
  quip?: string;
}

export interface CitationSource {
  title: string;
  url: string;
}

export interface ChatTurnMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: CompanionMode;
  provider?: string;
  tier?: 'tier1' | 'tier2' | 'preview';
  model?: string;
  webSearchRequested?: boolean;
  webSearchUsed?: boolean;
  followUps?: string[];
  sources?: CitationSource[];
  retryPrompt?: string;
  interrupted?: boolean;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
    refunded?: boolean;
  };
  pageTitle?: string;
  pageUrl?: string;
  ts: number;
}

export interface CorpusSearchHit {
  type: 'report' | 'learn' | 'glossary' | 'roast' | 'brief';
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  snippet: string;
  category: string;
  path: string;
  url: string;
  mdUrl?: string;
  score: number;
  publishedAt?: string;
  badge?: string;
}

export type PendingUnlockIntent =
  | { kind: 'companion'; mode: CompanionMode; prompt?: string }
  | { kind: 'research'; query: string; forceRefresh: boolean }
  | { kind: 'enable-web-search' };

export type OpenMaxBlockIntent =
  | { kind: 'companion'; prompt?: string; mode?: CompanionMode; autoRun?: boolean }
  | { kind: 'research'; query?: string; forceRefresh?: boolean }
  | { kind: 'search'; query?: string }
  | { kind: 'drawer'; tab?: DrawerTab };

export interface EmbeddedSurfaceHandle {
  focusSearch: () => void;
  scrollIntoView: () => void;
}

export interface MaxBlockState {
  ctx: ArticleContext;
  islandState: IslandState;
  tab: DrawerTab;
  selectedText: string;
  messages: ChatTurnMessage[];
  streaming: boolean;
  guestCheckActive: boolean;
  guestCheckInteractive: boolean;
  enableWebSearch: boolean;
  staleContextBanner: boolean;
  rateLimitUntil: number | null;
  lastErrorBanner: string;
  lastNoticeBanner: string;

  researchQuery: string;
  researchLoading: boolean;
  researchStage: string;
  researchStageKey: string;
  researchResult: PublicBriefDto | null;
  researchError: string;
  researchErrorCode: string;
  myBriefs: PublicBriefDto[];
  myBriefsLoaded: boolean;

  searchQuery: string;
  searchType: SearchFilterType;
  searchLoading: boolean;
  searchResults: CorpusSearchHit[];
  searchError: string;

  auth: {
    authenticated: boolean;
    user: { displayName?: string | null; email?: string | null } | null;
    companionRemaining: number;
    companionLimit: number;
    researchRemaining: number;
    researchLimit: number;
    turnstileSiteKey: string;
    emailAuthReady: boolean;
    guestPassActive: boolean;
    loaded: boolean;
  };
  gateOpen: boolean;
  justUnlocked: boolean;
  pendingIntent: PendingUnlockIntent | null;
}

const CHAT_STORAGE_KEY = 'blocking_max_chat_v2';
const LEGACY_BRIEFS_KEY = 'blocking_my_briefs_v2';
const MAX_PERSISTED_MESSAGES = 12;

export const COMPANION_MODES: Array<{ id: CompanionMode; label: string; short: string }> = [
  { id: 'roast', label: 'Roast Hype', short: 'Roast' },
  { id: 'alpha', label: '3-Line Alpha', short: 'Alpha' },
  { id: 'decode', label: 'Decode Stack', short: 'Decode' },
  { id: 'eli5', label: 'ELI5', short: 'ELI5' },
];

export const SEARCH_FILTER_TABS: Array<{ id: SearchFilterType; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'report', label: 'Reports' },
  { id: 'learn', label: 'Learn' },
  { id: 'glossary', label: 'Glossary' },
  { id: 'roast', label: 'Roasts' },
  { id: 'brief', label: 'Briefs' },
];

export const COLLECTION_BADGE: Record<string, string> = {
  report: 'REPORT',
  learn: 'LEARN',
  glossary: 'TERM',
  roast: 'ROAST',
  brief: 'BRIEF',
};

const DEFAULT_CTX: ArticleContext = {
  title: 'BLOCKING',
  url: 'https://blocking.net/',
  excerpt: '',
  quip: 'Ask Max Block to roast hype or verify claims.',
};

function readDomContext(): ArticleContext {
  if (typeof document === 'undefined') return DEFAULT_CTX;
  const el = document.getElementById('article-context-payload');
  if (!el?.textContent) return DEFAULT_CTX;
  try {
    return JSON.parse(el.textContent) as ArticleContext;
  } catch {
    return DEFAULT_CTX;
  }
}

export function hasSessionHintCookie(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split(';').some((part) => part.trim().startsWith('blocking_logged_in=1'));
}

export function hasGuestHintCookie(): boolean {
  if (typeof document === 'undefined') return false;
  return document.cookie.split(';').some((part) => part.trim().startsWith('blocking_guest_hint=1'));
}

function loadPersistedChat(): ChatTurnMessage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatTurnMessage[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m) =>
          m &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          !m.error
      )
      .slice(-MAX_PERSISTED_MESSAGES);
  } catch {
    return [];
  }
}

function persistChat(messages: ChatTurnMessage[]): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = messages
      .filter((m) => !m.error && m.content.trim().length > 0)
      .slice(-MAX_PERSISTED_MESSAGES);
    if (clean.length === 0) {
      window.localStorage.removeItem(CHAT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(clean));
    }
  } catch {
    // ignore quota errors
  }
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

let state: MaxBlockState = {
  ctx: DEFAULT_CTX,
  islandState: 'idle',
  tab: 'companion',
  selectedText: '',
  messages: [],
  streaming: false,
  guestCheckActive: false,
  guestCheckInteractive: false,
  enableWebSearch: false,
  staleContextBanner: false,
  rateLimitUntil: null,
  lastErrorBanner: '',
  lastNoticeBanner: '',

  researchQuery: '',
  researchLoading: false,
  researchStage: '',
  researchStageKey: '',
  researchResult: null,
  researchError: '',
  researchErrorCode: '',
  myBriefs: [],
  myBriefsLoaded: false,

  searchQuery: '',
  searchType: 'all',
  searchLoading: false,
  searchResults: [],
  searchError: '',

  auth: {
    authenticated: false,
    user: null,
    companionRemaining: 3,
    companionLimit: 3,
    researchRemaining: 0,
    researchLimit: 0,
    turnstileSiteKey: '',
    emailAuthReady: true,
    guestPassActive: false,
    loaded: false,
  },
  gateOpen: false,
  justUnlocked: false,
  pendingIntent: null,
};

const listeners = new Set<() => void>();
let clientHydrated = false;
let embeddedSurface: EmbeddedSurfaceHandle | null = null;
let guestTurnstileContainer: HTMLElement | null = null;

let authPromise: Promise<void> | null = null;
let searchAbortController: AbortController | null = null;
let companionAbortController: AbortController | null = null;
let researchAbortController: AbortController | null = null;
let lastActiveCompanionId: string | null = null;
let companionRafId: number | null = null;
let refundReconcileTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPendingCompanionRaf() {
  if (companionRafId !== null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(companionRafId);
  }
  companionRafId = null;
}

function clearRefundReconcileTimer() {
  if (refundReconcileTimer !== null) {
    clearTimeout(refundReconcileTimer);
    refundReconcileTimer = null;
  }
}

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function getMaxBlockSnapshot(): MaxBlockState {
  return state;
}

export function subscribeMaxBlock(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useMaxBlockStore(): MaxBlockState {
  return useSyncExternalStore(subscribeMaxBlock, getMaxBlockSnapshot, getMaxBlockSnapshot);
}

export function updateMaxBlockState(
  patch: Partial<MaxBlockState> | ((prev: MaxBlockState) => Partial<MaxBlockState>)
) {
  const nextPatch = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...nextPatch };
  emitChange();
}

export function registerEmbeddedSurface(handle: EmbeddedSurfaceHandle | null) {
  embeddedSurface = handle;
  if (handle && state.islandState === 'drawer') {
    state = { ...state, islandState: 'idle' };
    emitChange();
  }
}

export function isEmbeddedSurfaceActive(): boolean {
  return embeddedSurface !== null;
}

export function registerGuestTurnstileContainer(el: HTMLElement | null) {
  guestTurnstileContainer = el;
}

export function hydrateMaxBlockClient() {
  if (typeof window === 'undefined' || clientHydrated) return;
  clientHydrated = true;
  // Purge retired unscoped local briefs key to eliminate cross-user leakage
  try {
    window.localStorage.removeItem(LEGACY_BRIEFS_KEY);
  } catch {
    // ignore
  }
  const persisted = loadPersistedChat();
  const nextCtx = readDomContext();
  const domSiteKey = getDomTurnstileSiteKey();
  const lastMsg = persisted[persisted.length - 1];
  updateMaxBlockState({
    ctx: nextCtx,
    messages: persisted,
    staleContextBanner: Boolean(
      lastMsg?.pageUrl && nextCtx.url && lastMsg.pageUrl !== nextCtx.url
    ),
    auth: domSiteKey ? { ...state.auth, turnstileSiteKey: domSiteKey } : state.auth,
  });
}

export function syncDomContext() {
  if (typeof document === 'undefined') return;
  const nextCtx = readDomContext();
  const lastMsg = state.messages[state.messages.length - 1];
  updateMaxBlockState({
    ctx: nextCtx,
    selectedText: '',
    staleContextBanner: Boolean(
      lastMsg?.pageUrl && nextCtx.url && lastMsg.pageUrl !== nextCtx.url
    ),
  });
}

/**
 * Single surface-aware entry point for all buttons, header CTAs, footer CTAs,
 * `blocking:ask-max` events, and `⌘K` shortcuts.
 */
export function openMaxBlock(intent: OpenMaxBlockIntent) {
  if (intent.kind === 'search') {
    updateMaxBlockState({
      tab: 'search',
      islandState: embeddedSurface ? 'idle' : 'drawer',
      ...(intent.query !== undefined ? { searchQuery: intent.query } : {}),
    });
    if (embeddedSurface) {
      embeddedSurface.scrollIntoView();
      requestAnimationFrame(() => embeddedSurface?.focusSearch());
    }
    void runMaxBlockSiteSearch(intent.query ?? state.searchQuery, state.searchType);
    return;
  }

  if (intent.kind === 'research') {
    const query = intent.query && intent.query.trim() ? intent.query : state.researchQuery;
    updateMaxBlockState({
      tab: 'research',
      researchQuery: query,
      researchError: '',
      researchErrorCode: '',
      islandState: embeddedSurface ? 'idle' : 'drawer',
    });
    if (embeddedSurface) embeddedSurface.scrollIntoView();
    if (intent.query && intent.forceRefresh) {
      void executeMaxBlockResearch(intent.query, { forceRefresh: true });
    }
    return;
  }

  if (intent.kind === 'companion') {
    updateMaxBlockState({
      tab: 'companion',
      islandState: embeddedSurface ? 'idle' : 'drawer',
    });
    if (embeddedSurface) embeddedSurface.scrollIntoView();
    if (intent.autoRun === true || (intent.prompt && intent.autoRun !== false)) {
      void runMaxBlockCompanion(intent.mode ?? 'ask', intent.prompt);
    }
    return;
  }

  updateMaxBlockState({
    tab: intent.tab ?? state.tab,
    islandState: embeddedSurface ? 'idle' : 'drawer',
  });
  if (embeddedSurface) embeddedSurface.scrollIntoView();
}

/**
 * Promise-coalesced auth refresh (never silently drops post-OTP refreshes).
 */
export async function refreshMaxBlockAuth(opts?: {
  force?: boolean;
  includeQuota?: boolean;
}): Promise<void> {
  if (authPromise && !opts?.force) {
    return authPromise;
  }

  const run = (async () => {
    try {
      const qs = opts?.includeQuota ? '?includeQuota=1' : '';
      const res = await fetch(`/api/auth/me${qs}`, { credentials: 'include' });
      if (!res.ok) return;
      const data = (await res.json()) as AuthMeDto;
      const domKey = getDomTurnstileSiteKey();
      updateMaxBlockState({
        auth: {
          authenticated: Boolean(data.authenticated),
          user: data.user ?? null,
          companionRemaining: data.quotas?.companionRemaining ?? 3,
          companionLimit: data.quotas?.companionLimit ?? (data.authenticated ? 60 : 3),
          researchRemaining: data.quotas?.researchRemaining ?? 0,
          researchLimit: data.quotas?.researchLimit ?? (data.authenticated ? 5 : 0),
          turnstileSiteKey: data.turnstileSiteKey || domKey || state.auth.turnstileSiteKey,
          emailAuthReady: data.emailAuthReady !== false,
          guestPassActive: Boolean(data.guestPassActive),
          loaded: true,
        },
        ...(!data.authenticated ? { enableWebSearch: false } : {}),
      });
    } catch {
      // keep existing state on transient offline fetch
    }
  })();

  const tracked = run.finally(() => {
    if (authPromise === tracked) authPromise = null;
  });
  authPromise = tracked;
  return tracked;
}

export async function loadMyBriefs(force = false) {
  if (!state.auth.authenticated) {
    updateMaxBlockState({ myBriefs: [], myBriefsLoaded: false });
    return;
  }
  if (state.myBriefsLoaded && !force) return;
  try {
    const res = await fetch('/api/agent/my-briefs', { credentials: 'include' });
    if (!res.ok) return;
    const data = (await res.json()) as { briefs?: PublicBriefDto[] };
    if (Array.isArray(data.briefs)) {
      updateMaxBlockState({
        myBriefs: data.briefs,
        myBriefsLoaded: true,
      });
    }
  } catch {
    // ignore transient network errors
  }
}

export function openUnlockGate(pending?: PendingUnlockIntent) {
  updateMaxBlockState({
    gateOpen: true,
    justUnlocked: false,
    ...(pending ? { pendingIntent: pending } : {}),
  });
  if (!state.auth.loaded) {
    void refreshMaxBlockAuth();
  }
}

export function closeUnlockGate() {
  updateMaxBlockState({ gateOpen: false });
}

export function clearConversationThread() {
  cancelPendingCompanionRaf();
  if (companionAbortController) {
    companionAbortController.abort();
    companionAbortController = null;
  }
  lastActiveCompanionId = null;
  persistChat([]);
  updateMaxBlockState({
    messages: [],
    streaming: false,
    staleContextBanner: false,
    lastErrorBanner: '',
    lastNoticeBanner: '',
  });
}

export function stopCompanionStream() {
  cancelPendingCompanionRaf();
  if (companionAbortController) {
    companionAbortController.abort();
    companionAbortController = null;
  }
  if (lastActiveCompanionId) {
    const targetId = lastActiveCompanionId;
    lastActiveCompanionId = null;
    const next = state.messages.map((m) =>
      m.id === targetId ? { ...m, interrupted: true } : m
    );
    persistChat(next);
    updateMaxBlockState({ messages: next, streaming: false });
  } else {
    updateMaxBlockState({ streaming: false });
  }
}

export function cancelResearchRun() {
  clearRefundReconcileTimer();
  if (researchAbortController) {
    researchAbortController.abort();
    researchAbortController = null;
  }
  const pastPreSynthesis =
    state.researchStageKey === 'synthesis' || state.researchStageKey === 'persisting';
  updateMaxBlockState({
    researchLoading: false,
    researchStage: '',
    researchStageKey: '',
    researchError: pastPreSynthesis
      ? `Research canceled after synthesis started. Daily slot remains used (${state.auth.researchRemaining}/${state.auth.researchLimit || 5} left today).`
      : 'Research canceled before synthesis — daily slot refunded.',
    researchErrorCode: 'CANCELED',
  });
  if (!pastPreSynthesis) {
    void refreshMaxBlockAuth({ force: true });
    const timer = setTimeout(() => {
      refundReconcileTimer = null;
      void refreshMaxBlockAuth({ force: true });
    }, 600);
    if (typeof (timer as { unref?: () => void }).unref === 'function') {
      (timer as { unref: () => void }).unref();
    }
    refundReconcileTimer = timer;
  }
}

export async function signOutMaxBlock() {
  cancelPendingCompanionRaf();
  clearRefundReconcileTimer();
  companionAbortController?.abort();
  researchAbortController?.abort();
  searchAbortController?.abort();
  companionAbortController = null;
  researchAbortController = null;
  searchAbortController = null;
  lastActiveCompanionId = null;

  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(CHAT_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_BRIEFS_KEY);
    } catch {
      // ignore
    }
  }

  updateMaxBlockState({
    messages: [],
    myBriefs: [],
    myBriefsLoaded: false,
    researchResult: null,
    researchError: '',
    researchErrorCode: '',
    researchStage: '',
    researchStageKey: '',
    enableWebSearch: false,
    staleContextBanner: false,
    pendingIntent: null,
    streaming: false,
    researchLoading: false,
    lastErrorBanner: '',
    lastNoticeBanner: '',
  });
  await refreshMaxBlockAuth({ force: true });
}

export async function resumePendingIntent() {
  const pending = state.pendingIntent;
  updateMaxBlockState({ gateOpen: false, justUnlocked: false, pendingIntent: null });
  if (!pending) return;

  if (pending.kind === 'enable-web-search') {
    updateMaxBlockState({ enableWebSearch: true, tab: 'companion' });
    return;
  }
  if (pending.kind === 'research') {
    updateMaxBlockState({ tab: 'research', researchQuery: pending.query });
    await executeMaxBlockResearch(pending.query, { forceRefresh: pending.forceRefresh });
    return;
  }
  if (pending.kind === 'companion') {
    updateMaxBlockState({ tab: 'companion' });
    await runMaxBlockCompanion(pending.mode, pending.prompt);
  }
}

/**
 * Shared SSE stream parser that flushes trailing buffer lines at EOF
 * (prevents silently dropping final tokens or terminal metadata frames).
 */
async function parseSseStream<T>(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onEvent: (event: T) => void
): Promise<void> {
  const decoder = new TextDecoder();
  let buf = '';

  const dispatchLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const raw = trimmed.slice(5).trim();
    if (!raw || raw === '[DONE]') return;
    try {
      onEvent(JSON.parse(raw) as T);
    } catch {
      // ignore malformed chunk
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      buf += decoder.decode();
      if (buf.trim()) dispatchLine(buf);
      break;
    }
    buf += decoder.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop() ?? '';
    for (const line of lines) {
      dispatchLine(line);
    }
  }
}

export async function runMaxBlockCompanion(
  mode: CompanionMode,
  customPrompt?: string,
  opts?: { replaceAssistantId?: string }
) {
  if (state.streaming) return;
  if (state.rateLimitUntil && Date.now() < state.rateLimitUntil) return;

  const targetIdx = opts?.replaceAssistantId
    ? state.messages.findIndex((m) => m.id === opts.replaceAssistantId)
    : -1;
  const targetAssistant = targetIdx >= 0 ? state.messages[targetIdx] : null;
  const precedingUser =
    targetIdx > 0 && state.messages[targetIdx - 1]?.role === 'user'
      ? state.messages[targetIdx - 1]
      : null;

  const trimmedPrompt = customPrompt?.trim() ?? targetAssistant?.retryPrompt;
  const displayUserText =
    trimmedPrompt ||
    (mode === 'roast'
      ? 'Roast the hype & expose any weak assumptions on this page.'
      : mode === 'alpha'
        ? 'Give me the 3-line institutional alpha.'
        : mode === 'decode'
          ? 'Decode the technical AI × Web3 stack here.'
          : 'Explain this simply (ELI5).');

  // When retrying a failed assistant turn, exclude the failed turn AND its preceding user turn
  // so the server does not receive a duplicated user prompt.
  const historySliceEnd = targetIdx >= 0 ? (precedingUser ? targetIdx - 1 : targetIdx) : state.messages.length;
  const priorHistory = state.messages
    .slice(0, historySliceEnd)
    .filter((m) => !m.error && m.content.trim().length > 0 && !(m.interrupted && m.content.length < 40))
    .slice(-8)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 1600),
    }));

  const assistantId = opts?.replaceAssistantId || uid('a');
  const webSearchRequested = Boolean(state.auth.authenticated && state.enableWebSearch);

  let nextMessages: ChatTurnMessage[];
  if (opts?.replaceAssistantId) {
    nextMessages = state.messages.map((m) =>
      m.id === assistantId
        ? {
            ...m,
            content: '',
            error: undefined,
            interrupted: undefined,
            retryPrompt: trimmedPrompt,
            webSearchRequested,
            webSearchUsed: undefined,
          }
        : m
    );
  } else {
    const userMsg: ChatTurnMessage = {
      id: uid('u'),
      role: 'user',
      content: displayUserText,
      mode,
      pageTitle: state.ctx.title,
      pageUrl: state.ctx.url,
      ts: Date.now(),
    };
    const assistantMsg: ChatTurnMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      mode,
      retryPrompt: trimmedPrompt,
      webSearchRequested,
      pageTitle: state.ctx.title,
      pageUrl: state.ctx.url,
      ts: Date.now(),
    };
    nextMessages = [...state.messages, userMsg, assistantMsg].slice(-MAX_PERSISTED_MESSAGES);
  }

  lastActiveCompanionId = assistantId;
  const ac = new AbortController();
  companionAbortController = ac;

  updateMaxBlockState({
    islandState: embeddedSurface ? 'idle' : 'drawer',
    tab: 'companion',
    streaming: true,
    staleContextBanner: false,
    lastErrorBanner: '',
    lastNoticeBanner: '',
    messages: nextMessages,
  });

  const patchAssistant = (patchFn: (msg: ChatTurnMessage) => ChatTurnMessage, save = false) => {
    const updated = state.messages.map((m) => (m.id === assistantId ? patchFn(m) : m));
    if (save) persistChat(updated);
    updateMaxBlockState({ messages: updated });
  };

  const waitForGuestContainer = async (maxWaitMs = 600): Promise<HTMLElement | null> => {
    const started = Date.now();
    while (!guestTurnstileContainer && Date.now() - started < maxWaitMs) {
      await new Promise((r) => setTimeout(r, 25));
    }
    return guestTurnstileContainer;
  };

  try {
    let turnstileToken: string | undefined;
    let siteKey = state.auth.turnstileSiteKey || getDomTurnstileSiteKey();

    // Anonymous guest-pass handshake on first turn when no guest hint cookie is set
    if (!state.auth.authenticated && !hasGuestHintCookie() && !state.auth.guestPassActive) {
      if (!siteKey) {
        await refreshMaxBlockAuth({ force: true });
        siteKey = state.auth.turnstileSiteKey || getDomTurnstileSiteKey();
      }
      const container = siteKey ? await waitForGuestContainer() : null;
      if (siteKey && container) {
        updateMaxBlockState({ guestCheckActive: true, guestCheckInteractive: false });
        try {
          turnstileToken = await executeGuestPassTurnstile(
            container,
            siteKey,
            (interactive) => updateMaxBlockState({ guestCheckInteractive: interactive })
          );
        } catch (err) {
          patchAssistant(
            (m) => ({
              ...m,
              error: {
                code: 'TURNSTILE_REQUIRED',
                message: err instanceof Error ? err.message : 'Verification canceled.',
                retryable: true,
              },
            }),
            false
          );
          return;
        } finally {
          updateMaxBlockState({ guestCheckActive: false, guestCheckInteractive: false });
        }
      }
    }

    const doFetch = (tok?: string) =>
      fetch('/api/agent/companion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        signal: ac.signal,
        body: JSON.stringify({
          pageTitle: state.ctx.title,
          pageUrl: state.ctx.url,
          pageExcerpt: state.ctx.excerpt,
          selectedText: state.selectedText || undefined,
          prompt: trimmedPrompt,
          mode,
          history: priorHistory,
          enableWebSearch: webSearchRequested,
          ...(tok ? { turnstileToken: tok } : {}),
        }),
      });

    let res = await doFetch(turnstileToken);

    // Retry once with fresh Turnstile token if server rejected expired guest cookie or siteKey loaded late
    if (res.status === 403 && !turnstileToken && !state.auth.authenticated) {
      const errBody = (await res.json().catch(() => ({}))) as { code?: string };
      if (errBody.code === 'TURNSTILE_REQUIRED') {
        if (!siteKey) {
          await refreshMaxBlockAuth({ force: true });
          siteKey = state.auth.turnstileSiteKey || getDomTurnstileSiteKey();
        }
        const container = siteKey ? await waitForGuestContainer() : null;
        if (siteKey && container) {
          updateMaxBlockState({ guestCheckActive: true, guestCheckInteractive: false });
          try {
            const freshTok = await executeGuestPassTurnstile(
              container,
              siteKey,
              (interactive) => updateMaxBlockState({ guestCheckInteractive: interactive })
            );
            res = await doFetch(freshTok);
          } finally {
            updateMaxBlockState({ guestCheckActive: false, guestCheckInteractive: false });
          }
        }
      }
    }

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as {
        code?: string;
        error?: string;
        retryAfter?: number;
        refunded?: boolean;
        remaining?: number;
      };

      if (res.status === 429) {
        if (errData.code === 'RATE_LIMITED') {
          const retryHeader = Number(res.headers.get('retry-after') || errData.retryAfter || 5);
          const clampSec = Math.max(1, Math.min(60, Number.isFinite(retryHeader) ? retryHeader : 5));
          updateMaxBlockState({
            rateLimitUntil: Date.now() + clampSec * 1000,
            lastErrorBanner: errData.error || `Rate limited — retry in ${clampSec}s.`,
          });
          patchAssistant(
            (m) => ({
              ...m,
              error: {
                code: 'RATE_LIMITED',
                message: errData.error || `Too many requests — retry in ${clampSec}s.`,
                retryable: true,
              },
            }),
            false
          );
          return;
        }

        if (errData.code === 'QUOTA_EXCEEDED') {
          updateMaxBlockState({
            auth: { ...state.auth, companionRemaining: 0 },
            pendingIntent: { kind: 'companion', mode, prompt: trimmedPrompt },
            gateOpen: true,
            justUnlocked: false,
          });
          patchAssistant(
            (m) => ({
              ...m,
              error: {
                code: 'QUOTA_EXCEEDED',
                message: errData.error || 'Free daily allowance (3/3) reached.',
                retryable: false,
              },
            }),
            false
          );
          return;
        }

        updateMaxBlockState({
          auth: { ...state.auth, companionRemaining: 0 },
          lastErrorBanner: errData.error || 'Daily limit reached. Resets at 00:00 UTC.',
        });
        patchAssistant(
          (m) => ({
            ...m,
            error: {
              code: errData.code || 'USER_LIMIT',
              message: errData.error || 'Daily limit reached.',
              retryable: false,
            },
          }),
          false
        );
        return;
      }

      if (typeof errData.remaining === 'number') {
        updateMaxBlockState({
          auth: { ...state.auth, companionRemaining: errData.remaining },
        });
      }

      patchAssistant(
        (m) => ({
          ...m,
          error: {
            code: errData.code || 'UPSTREAM_UNAVAILABLE',
            message: errData.error || `Request failed (HTTP ${res.status}).`,
            retryable: res.status >= 500 || errData.code === 'TURNSTILE_REQUIRED',
            refunded: errData.refunded,
          },
        }),
        false
      );
      return;
    }

    const headerRemaining = Number(res.headers.get('x-blocking-remaining'));
    if (Number.isFinite(headerRemaining)) {
      updateMaxBlockState({
        auth: { ...state.auth, companionRemaining: headerRemaining, guestPassActive: true },
      });
    }

    if (!res.body) {
      patchAssistant(
        (m) => ({
          ...m,
          error: { code: 'UPSTREAM_UNAVAILABLE', message: 'Empty response stream.', retryable: true },
        }),
        false
      );
      return;
    }

    // Batch streaming token deltas via requestAnimationFrame to eliminate per-token Markdown re-parse jank
    let acc = '';
    let rafPending = false;
    let rafCancelled = false;
    let sawDoneFrame = false;
    let sawErrorFrame = false;
    const cancelRaf = () => {
      rafCancelled = true;
      rafPending = false;
      cancelPendingCompanionRaf();
    };
    const scheduleFlush = () => {
      if (rafPending || rafCancelled) return;
      rafPending = true;
      companionRafId = requestAnimationFrame(() => {
        companionRafId = null;
        rafPending = false;
        if (rafCancelled || ac.signal.aborted) return;
        patchAssistant((m) => ({ ...m, content: acc }), false);
      });
    };

    const reader = res.body.getReader();
    await parseSseStream<CompanionSseChunk>(reader, (parsed) => {
      if (parsed.token) {
        acc += parsed.token;
        scheduleFlush();
      }
      if (parsed.done) {
        sawDoneFrame = true;
        cancelRaf();
        if (typeof parsed.remaining === 'number') {
          updateMaxBlockState({
            auth: { ...state.auth, companionRemaining: parsed.remaining, guestPassActive: true },
          });
        }
        const wasInterrupted = Boolean(parsed.interrupted || parsed.error);
        if (wasInterrupted) sawErrorFrame = true;
        patchAssistant(
          (m) => ({
            ...m,
            content: acc,
            provider: parsed.provider,
            tier: parsed.tier,
            model: parsed.model,
            webSearchUsed: parsed.webSearchUsed,
            followUps: Array.isArray(parsed.followUps) ? parsed.followUps : m.followUps,
            sources: Array.isArray(parsed.sources) ? parsed.sources : m.sources,
            ...(wasInterrupted
              ? {
                  interrupted: true,
                  error: {
                    code: parsed.code || 'STREAM_INTERRUPTED',
                    message: parsed.error || 'Stream interrupted mid-generation.',
                    retryable: true,
                  },
                }
              : {}),
          }),
          !wasInterrupted
        );
      } else if (parsed.error || parsed.interrupted) {
        sawErrorFrame = true;
        cancelRaf();
        patchAssistant(
          (m) => ({
            ...m,
            content: acc,
            interrupted: true,
            error: {
              code: parsed.code || 'STREAM_INTERRUPTED',
              message: parsed.error || 'Stream interrupted mid-generation.',
              retryable: true,
            },
          }),
          false
        );
      }
    });

    cancelRaf();
    if (!sawDoneFrame && !sawErrorFrame && !ac.signal.aborted) {
      patchAssistant(
        (m) => ({
          ...m,
          content: acc,
          interrupted: true,
          error: {
            code: 'STREAM_INTERRUPTED',
            message: 'Stream closed unexpectedly before finishing.',
            retryable: true,
          },
        }),
        Boolean(acc.trim())
      );
    }
  } catch (err) {
    cancelPendingCompanionRaf();
    if (ac.signal.aborted) {
      patchAssistant((m) => ({ ...m, interrupted: true }), true);
    } else {
      patchAssistant(
        (m) => ({
          ...m,
          error: {
            code: 'NETWORK_ERROR',
            message: err instanceof Error ? err.message : 'Connection interrupted.',
            retryable: true,
          },
        }),
        false
      );
    }
  } finally {
    cancelPendingCompanionRaf();
    if (companionAbortController === ac) companionAbortController = null;
    if (lastActiveCompanionId === assistantId) lastActiveCompanionId = null;
    updateMaxBlockState({ streaming: false, guestCheckActive: false, guestCheckInteractive: false });
  }
}

export async function executeMaxBlockResearch(
  query: string,
  opts?: { forceRefresh?: boolean }
) {
  const clean = query.trim();
  if (clean.length < 3 || state.researchLoading) return;
  clearRefundReconcileTimer();

  if (!state.auth.authenticated && !state.auth.loaded && hasSessionHintCookie()) {
    await refreshMaxBlockAuth();
  }

  if (!state.auth.authenticated) {
    openUnlockGate({ kind: 'research', query: clean, forceRefresh: Boolean(opts?.forceRefresh) });
    return;
  }

  const ac = new AbortController();
  researchAbortController = ac;

  updateMaxBlockState({
    researchQuery: clean,
    researchLoading: true,
    researchStage: 'Checking 6-hour research cache...',
    researchStageKey: 'cache_check',
    researchError: '',
    researchErrorCode: '',
    researchResult: null,
  });

  try {
    const res = await fetch('/api/agent/research?stream=1', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
      },
      credentials: 'include',
      signal: ac.signal,
      body: JSON.stringify({ query: clean, forceRefresh: Boolean(opts?.forceRefresh) }),
    });

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
      if (res.status === 401) {
        openUnlockGate({ kind: 'research', query: clean, forceRefresh: Boolean(opts?.forceRefresh) });
        return;
      }
      updateMaxBlockState({
        researchError: errData.error || `Research failed (HTTP ${res.status}).`,
        researchErrorCode: errData.code || 'ERROR',
      });
      return;
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !res.body) {
      const json = (await res.json()) as { ok: boolean; brief?: PublicBriefDto; remaining?: number; error?: string; code?: string };
      if (json.ok && json.brief) {
        updateMaxBlockState({
          researchResult: json.brief,
          ...(typeof json.remaining === 'number'
            ? { auth: { ...state.auth, researchRemaining: json.remaining } }
            : {}),
        });
        void loadMyBriefs(true);
      } else {
        updateMaxBlockState({
          researchError: json.error || 'Research failed.',
          researchErrorCode: json.code || 'ERROR',
        });
      }
      return;
    }

    const reader = res.body.getReader();
    await parseSseStream<ResearchSseEvent>(reader, (evt) => {
      if (evt.stage === 'error') {
        updateMaxBlockState({
          researchError: evt.error || 'Research pipeline failed.',
          researchErrorCode: evt.code || 'ERROR',
          researchStage: '',
          researchStageKey: '',
          ...(typeof evt.remaining === 'number'
            ? { auth: { ...state.auth, researchRemaining: evt.remaining } }
            : {}),
        });
        return;
      }
      if (evt.stage === 'done' && evt.brief) {
        updateMaxBlockState({
          researchResult: evt.brief,
          researchStage: '',
          researchStageKey: '',
          ...(typeof evt.remaining === 'number'
            ? { auth: { ...state.auth, researchRemaining: evt.remaining } }
            : {}),
        });
        void loadMyBriefs(true);
        return;
      }
      if (evt.stage) {
        updateMaxBlockState({
          researchStageKey: evt.stage,
          ...(evt.message ? { researchStage: evt.message } : {}),
          ...(typeof evt.remaining === 'number'
            ? { auth: { ...state.auth, researchRemaining: evt.remaining } }
            : {}),
        });
      }
    });
  } catch (err) {
    if (!ac.signal.aborted) {
      updateMaxBlockState({
        researchError: err instanceof Error ? err.message : 'Network error running deep research.',
        researchErrorCode: 'NETWORK_ERROR',
      });
    }
  } finally {
    if (researchAbortController === ac) researchAbortController = null;
    updateMaxBlockState({ researchLoading: false, researchStage: '', researchStageKey: '' });
  }
}

export async function runMaxBlockSiteSearch(query: string, type: SearchFilterType = state.searchType) {
  if (searchAbortController) {
    searchAbortController.abort();
  }
  const ac = new AbortController();
  searchAbortController = ac;

  updateMaxBlockState({ searchLoading: true, searchError: '' });
  try {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    params.set('type', type);
    params.set('limit', '12');

    const res = await fetch(`/api/search?${params.toString()}`, { signal: ac.signal });
    if (!res.ok) {
      updateMaxBlockState({ searchError: `Search unavailable (HTTP ${res.status})` });
      return;
    }
    const data = (await res.json()) as { results?: CorpusSearchHit[] };
    updateMaxBlockState({ searchResults: Array.isArray(data.results) ? data.results : [] });
  } catch (err) {
    if ((err as { name?: string })?.name !== 'AbortError') {
      updateMaxBlockState({ searchError: 'Search request failed.' });
    }
  } finally {
    if (searchAbortController === ac) {
      updateMaxBlockState({ searchLoading: false });
    }
  }
}
