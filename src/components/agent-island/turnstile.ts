interface TurnstileWidgetOptions {
  sitekey: string;
  theme?: 'dark' | 'light' | 'auto';
  size?: 'normal' | 'compact' | 'flexible';
  appearance?: 'always' | 'execute' | 'interaction-only';
  action?: string;
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
  'before-interactive-callback'?: () => void;
  'after-interactive-callback'?: () => void;
}

export interface TurnstileApi {
  render: (el: HTMLElement, opts: TurnstileWidgetOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

/**
 * Lazy singleton loader for Cloudflare Turnstile (`render=explicit`).
 * Keeps Turnstile completely out of `<head>` on initial page load and resolves
 * deterministically without async race conditions.
 */
export function loadTurnstileScript(timeoutMs = 10_000): Promise<TurnstileApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Turnstile requires a browser environment'));
  }
  if (window.turnstile) {
    return Promise.resolve(window.turnstile);
  }
  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise<TurnstileApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="challenges.cloudflare.com/turnstile"]'
    );
    const timer = window.setTimeout(() => {
      scriptPromise = null;
      reject(new Error('Turnstile script load timed out'));
    }, timeoutMs);

    const finish = () => {
      if (window.turnstile) {
        window.clearTimeout(timer);
        resolve(window.turnstile);
      } else {
        window.clearTimeout(timer);
        scriptPromise = null;
        reject(new Error('Turnstile API unavailable after script load'));
      }
    };

    if (existing) {
      if (window.turnstile) {
        finish();
        return;
      }
      existing.addEventListener('load', finish, { once: true });
      existing.addEventListener(
        'error',
        () => {
          window.clearTimeout(timer);
          scriptPromise = null;
          reject(new Error('Failed to load Turnstile verification script'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = finish;
    script.onerror = () => {
      window.clearTimeout(timer);
      scriptPromise = null;
      reject(new Error('Failed to load Turnstile verification script'));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export function getDomTurnstileSiteKey(): string {
  if (typeof document === 'undefined') return '';
  const el = document.getElementById('max-block-persist-shell');
  return (
    el?.dataset.turnstileSitekey?.trim() ||
    document.body?.dataset.turnstileSitekey?.trim() ||
    ''
  );
}

/**
 * Runs a single `interaction-only` Turnstile challenge inside `container`
 * for the given action (`companion_guest`, `subscribe`, etc.).
 */
export async function executeInteractionTurnstile(
  container: HTMLElement,
  siteKey: string,
  action: string,
  onInteractiveChange?: (interactive: boolean) => void
): Promise<string> {
  const api = await loadTurnstileScript();
  return new Promise<string>((resolve, reject) => {
    container.textContent = '';
    let widgetId = '';
    let settled = false;

    const cleanup = () => {
      onInteractiveChange?.(false);
      if (widgetId) {
        try {
          api.remove(widgetId);
        } catch {
          // ignore
        }
        widgetId = '';
      }
      container.textContent = '';
    };

    const fail = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(msg));
    };

    const timer = window.setTimeout(() => fail('Verification timed out. Please retry.'), 60_000);

    try {
      widgetId = api.render(container, {
        sitekey: siteKey,
        theme: 'dark',
        appearance: 'interaction-only',
        action,
        'before-interactive-callback': () => onInteractiveChange?.(true),
        'after-interactive-callback': () => onInteractiveChange?.(false),
        callback: (token: string) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          cleanup();
          resolve(token);
        },
        'error-callback': () => {
          window.clearTimeout(timer);
          fail('Bot verification encountered an error. Please retry.');
        },
        'expired-callback': () => {
          window.clearTimeout(timer);
          fail('Verification expired. Please retry.');
        },
      });
    } catch {
      window.clearTimeout(timer);
      fail('Unable to initialize verification widget.');
    }
  });
}

export async function executeGuestPassTurnstile(
  container: HTMLElement,
  siteKey: string,
  onInteractiveChange?: (interactive: boolean) => void
): Promise<string> {
  return executeInteractionTurnstile(container, siteKey, 'companion_guest', onInteractiveChange);
}
