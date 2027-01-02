import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { CheckCircle2, Mail, ShieldCheck, X } from 'lucide-react';
import BrandMark from '../BrandMark';
import {
  closeUnlockGate,
  refreshMaxBlockAuth,
  resumePendingIntent,
  updateMaxBlockState,
  useMaxBlockStore,
} from './maxBlockStore';
import { getDomTurnstileSiteKey, loadTurnstileScript } from './turnstile';

type GateStep = 'email' | 'otp' | 'unlocked';

export default function UnlockGateDialog() {
  const store = useMaxBlockStore();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string>('');
  const otpInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<GateStep>('email');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileNonce, setTurnstileNonce] = useState(0);
  const [turnstileFailed, setTurnstileFailed] = useState(false);
  const [isLocalhost, setIsLocalhost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const requiresTurnstile = Boolean(store.auth.turnstileSiteKey);
  const blockForTurnstile =
    requiresTurnstile && !turnstileToken && !(isLocalhost && turnstileFailed);

  useEffect(() => {
    setIsLocalhost(
      ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname.toLowerCase())
    );
  }, []);

  // Sync native <dialog> top-layer open/close state cleanly
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    if (store.gateOpen) {
      if (!dlg.open) {
        dlg.showModal();
      }
      setStep(store.justUnlocked ? 'unlocked' : 'email');
    } else if (dlg.open) {
      dlg.close();
    }
  }, [store.gateOpen, store.justUnlocked]);

  // Countdown for resend OTP button
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldown]);

  // Lazy-load explicit Turnstile widget strictly on Step 1 when modal opens
  useEffect(() => {
    if (!store.gateOpen || step !== 'email') return;
    const siteKey = store.auth.turnstileSiteKey || getDomTurnstileSiteKey();
    if (!siteKey || !turnstileRef.current) return;
    if (!store.auth.turnstileSiteKey) {
      updateMaxBlockState((prev) => ({
        auth: { ...prev.auth, turnstileSiteKey: siteKey },
      }));
    }

    let cancelled = false;
    setTurnstileFailed(false);
    void loadTurnstileScript()
      .then((api) => {
        if (cancelled || !turnstileRef.current) return;
        turnstileRef.current.textContent = '';
        widgetIdRef.current = api.render(turnstileRef.current, {
          sitekey: siteKey,
          theme: 'dark',
          size: 'flexible',
          action: 'auth_otp_request',
          callback: (tok: string) => {
            setTurnstileFailed(false);
            setTurnstileToken(tok);
          },
          'expired-callback': () => setTurnstileToken(''),
          'error-callback': () => {
            setTurnstileToken('');
            setTurnstileFailed(true);
            setError('Bot verification error — please reload the widget.');
          },
        });
      })
      .catch(() => {
        if (!cancelled) {
          setTurnstileFailed(true);
          setError('Unable to load human verification widget. Check your connection.');
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = '';
      }
      setTurnstileToken('');
      setTurnstileFailed(false);
    };
  }, [store.gateOpen, step, store.auth.turnstileSiteKey, turnstileNonce]);

  useEffect(() => {
    if (step === 'otp') {
      requestAnimationFrame(() => otpInputRef.current?.focus());
    }
  }, [step]);

  const handleClose = () => {
    setError('');
    setOtpCode('');
    setTurnstileToken('');
    setTurnstileFailed(false);
    setStep('email');
    closeUnlockGate();
  };

  const handleRequestOtp = async (e?: SyntheticEvent<HTMLFormElement>) => {
    e?.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || busy) return;

    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/email/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          email: cleanEmail,
          turnstileToken: turnstileToken || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        cooldownSeconds?: number;
        retryAfter?: number;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || `Could not send verification code (HTTP ${res.status}).`);
        if (typeof data.retryAfter === 'number') setCooldown(data.retryAfter);
        return;
      }
      setCooldown(data.cooldownSeconds ?? 60);
      setOtpCode('');
      setStep('otp');
    } catch {
      setError('Network error requesting verification code.');
    } finally {
      setBusy(false);
      // Turnstile tokens are single-use: always reset after submission
      setTurnstileToken('');
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.reset(widgetIdRef.current);
        } catch {
          // ignore
        }
      }
    }
  };

  const submitOtpCode = async (code: string) => {
    if (!/^\d{6}$/.test(code) || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/email/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: email.trim().toLowerCase(), code }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setError(data.error || 'Invalid or expired code.');
        return;
      }
      await refreshMaxBlockAuth({ force: true });
      updateMaxBlockState({ justUnlocked: true });
      setStep('unlocked');
    } catch {
      setError('Network error verifying code.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySubmit = (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    void submitOtpCode(otpCode);
  };

  return (
    <dialog
      ref={dialogRef}
      id="max-block-unlock-dialog"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) handleClose();
      }}
      className="unlock-dialog m-auto w-[min(92vw,420px)] rounded-[2px] border border-control bg-island text-zinc-100 p-0 shadow-[0_28px_64px_-12px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.08)]"
    >
      <div className="p-6 space-y-5">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-widest text-[#38bdf8] font-semibold">
              <BrandMark size={13} accent="var(--accent-brand, #ff4d00)" className="shrink-0 text-[#fafafa]" />
              <span>BLOCKING · Verified Access ($0 Free)</span>
            </p>
            <h2 className="font-sans font-extrabold text-xl text-white tracking-tight">
              {step === 'unlocked'
                ? 'Verified & Unlocked'
                : step === 'otp'
                  ? 'Enter Verification Code'
                  : 'Unlock Max Block'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close unlock dialog"
            className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] rounded-[2px] border border-control text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </header>

        {step === 'email' && (
          <form onSubmit={handleRequestOtp} className="space-y-4">
            <p className="text-xs text-zinc-300 leading-relaxed">
              Verify your email with a single-use 6-digit code to unlock 60/day companion chats, live web verification, and 5 Deep Research briefs/day.
            </p>

            {!store.auth.emailAuthReady && (
              <div className="p-3 rounded-[2px] border border-amber-500/40 bg-amber-500/10 font-mono text-xs text-amber-200">
                Email OTP delivery is not configured in this environment. Anonymous Max Block queries still work.
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="unlock-email-input" className="font-mono text-[11px] text-zinc-300 block">
                Email address
              </label>
              <input
                id="unlock-email-input"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="w-full min-h-[44px] px-3 rounded-[2px] border border-control bg-stage text-base sm:text-sm text-white placeholder:text-muted outline-none focus:border-[#a78bfa]"
              />
            </div>

            {/* Reserved fixed height prevents modal CLS while Turnstile loads */}
            <div className="min-h-[65px] flex items-center justify-center bg-black/25 border border-white/10 rounded-[2px] p-1">
              <div ref={turnstileRef} className="w-full" />
            </div>

            {error && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p role="alert" className="font-mono text-xs text-[#ffb499]">
                  {error}
                </p>
                {requiresTurnstile && !turnstileToken && turnstileFailed && (
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setTurnstileFailed(false);
                      setTurnstileNonce((n) => n + 1);
                    }}
                    className="font-mono text-[11px] text-[#c4b5fd] hover:underline cursor-pointer"
                  >
                    Retry check
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !email.trim() || !store.auth.emailAuthReady || blockForTurnstile}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-[2px] bg-[#ff4d00] text-[#09090b] font-mono text-xs font-bold uppercase tracking-wider hover:brightness-110 disabled:opacity-40 cursor-pointer"
            >
              <Mail className="size-4" aria-hidden="true" />
              <span>
                {busy
                  ? 'Sending code...'
                  : blockForTurnstile
                    ? 'Verifying browser...'
                    : 'Send 6-Digit Code'}
              </span>
            </button>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={handleVerifySubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="unlock-otp-input" className="font-mono text-[11px] text-zinc-200 block">
                6-digit verification code
              </label>
              {/* Hint placed ABOVE input per sms-otp-form guidance so keyboards/autofill never cover it */}
              <p id="unlock-otp-hint" className="text-xs text-zinc-400">
                Enter the 6-digit code sent to <strong className="text-zinc-200">{email}</strong>. Expires in 10 minutes.
              </p>
              <input
                ref={otpInputRef}
                id="unlock-otp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                aria-describedby="unlock-otp-hint"
                required
                value={otpCode}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtpCode(digits);
                  if (digits.length === 6) {
                    void submitOtpCode(digits);
                  }
                }}
                placeholder="000000"
                className="w-full min-h-[50px] px-4 rounded-[2px] border border-control bg-stage text-center font-mono text-xl tracking-[0.4em] text-white placeholder:text-muted outline-none focus:border-[#a78bfa]"
              />
            </div>

            {error && (
              <p role="alert" className="font-mono text-xs text-[#ffb499]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || otpCode.length !== 6}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-[2px] bg-[#ff4d00] text-[#09090b] font-mono text-xs font-bold uppercase tracking-wider hover:brightness-110 disabled:opacity-40 cursor-pointer"
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              <span>{busy ? 'Verifying...' : 'Verify & Unlock'}</span>
            </button>

            <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-zinc-400 pt-1">
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setError('');
                  setOtpCode('');
                }}
                className="hover:text-white cursor-pointer"
              >
                ← Change email
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || busy}
                onClick={() => {
                  setStep('email');
                  setError('');
                }}
                className="text-[#c4b5fd] hover:underline disabled:opacity-40 cursor-pointer"
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Send new code'}
              </button>
            </div>
          </form>
        )}

        {step === 'unlocked' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[2px] border border-emerald-500/35 bg-emerald-500/10 flex items-start gap-2.5">
              <CheckCircle2 className="size-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-xs text-emerald-100 leading-relaxed">
                Email verified. You now have 60 companion queries/day with live web verification and 5 Deep Research briefs/day.
              </p>
            </div>

            <a
              href="https://t.me/blocking_net"
              target="_blank"
              rel="noopener noreferrer"
              className="block w-full text-center min-h-[40px] leading-[40px] rounded-[2px] border border-white/20 text-xs font-mono text-[#7dd3fc] hover:bg-white/5"
            >
              Join BLOCKING on Telegram @blocking_net ↗
            </a>

            <button
              type="button"
              onClick={() => void resumePendingIntent()}
              className="w-full min-h-[44px] rounded-[2px] bg-white text-[#09090b] font-mono text-xs font-bold uppercase tracking-wider hover:brightness-95 cursor-pointer"
            >
              {store.pendingIntent ? 'Resume Query →' : 'Continue to Max Block'}
            </button>
          </div>
        )}
      </div>
    </dialog>
  );
}
