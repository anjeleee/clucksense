import React, { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { BrandMark, BrandWordmark } from './BrandMark.jsx';
import { t } from '../i18n/index.js';

function mapLoginErrorToPlainWords(err) {
  if (!err) {
    return t('login.wrongCredentials');
  }
  if (err.status === 423) {
    return t('login.accountLocked');
  }
  if (err.status === 403) {
    return err.message || t('login.accountDisabled');
  }
  if (err.status === 401 || err.status === 400) {
    return t('login.wrongCredentials');
  }
  if (err.status === 429) {
    return t('login.tooManyAttempts');
  }
  if (!err.status || err.status >= 500 || err.name === 'TypeError') {
    return t('login.serverUnreachable');
  }
  return err.message || t('login.wrongCredentials');
}

function isElevatedUsernameHint(value) {
  return /(manager|admin|researcher)/i.test(value || '');
}

const MODAL_HIGHLIGHTS = [
  {
    num: '01',
    title: 'Farm-isolated live monitoring',
    body: 'Each account sees only its assigned farm cameras, counts, and behavioral alerts.'
  },
  {
    num: '02',
    title: 'Encrypted credentials & masked SMS',
    body: 'Camera stream links and optional staff mobile numbers stay encrypted with AES-256-GCM.'
  },
  {
    num: '03',
    title: 'Warning indicators, never a diagnosis',
    body: 'Built to guide physical pen rounds quickly from a phone or desktop.'
  }
];

/**
 * Reusable CluckSense split sign-in card body used inside both LoginModal (over Landing)
 * and the standalone /login route so authentication logic, error mapping, and legal modal
 * links stay identical everywhere.
 */
export function SignInSplitCard({
  headingId,
  autoFocusUsername = false,
  onSuccess = null,
  onOpenLegal = null,
  onClose = null
}) {
  const { signIn } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [staySignedIn, setStaySignedIn] = useState(true);
  const [stayTouched, setStayTouched] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const usernameRef = useRef(null);
  const passwordRef = useRef(null);
  const fieldUid = useId();

  function handleUsernameChange(nextValue) {
    setUsername(nextValue);
    if (!stayTouched) {
      setStaySignedIn(!isElevatedUsernameHint(nextValue));
    }
    if (errorMessage) setErrorMessage('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setErrorMessage(t('login.missingFields'));
      usernameRef.current?.focus();
      return;
    }
    if (!password) {
      setErrorMessage(t('login.missingFields'));
      passwordRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setErrorMessage('');
    try {
      const signedInUser = await signIn(
        trimmedUsername,
        password,
        stayTouched ? staySignedIn : undefined
      );
      onSuccess?.(signedInUser);
    } catch (err) {
      setErrorMessage(mapLoginErrorToPlainWords(err));
    } finally {
      setSubmitting(false);
    }
  }

  const usernameInputId = `${fieldUid}-username`;
  const passwordInputId = `${fieldUid}-password`;
  const stayInputId = `${fieldUid}-stay`;
  const warningTextId = `${fieldUid}-pw-warning`;

  return (
    <div className="relative grid grid-cols-1 overflow-hidden bg-card md:grid-cols-12">
      {/* Top-Right Close Button (Modal context) */}
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute right-3.5 top-3.5 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-cream hover:text-charcoal"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      )}

      {/* Left Column: Clean White Sign-In Form */}
      <div className="p-6 sm:p-8 md:col-span-7 md:p-9">
        <div className="flex items-center gap-3">
          <BrandMark size="md" priority decorative />
          <BrandWordmark className="text-xl" />
        </div>

        <div className="mt-5 space-y-1.5">
          <h1
            id={headingId}
            className="font-display text-2xl font-extrabold tracking-tight text-charcoal sm:text-[1.75rem]"
          >
            {t('login.title')}
          </h1>
          <p className="text-sm leading-relaxed text-muted">{t('login.subtitle')}</p>
        </div>

        {/* Always-mounted aria-live error region */}
        <div aria-live="assertive" aria-atomic="true" className="mt-3.5">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[12px] border border-warningBorder bg-warningTint px-3.5 py-2.5 text-sm font-medium text-charcoal"
            >
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-warningText"
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
          )}
        </div>

        <form
          method="post"
          action="/api/auth/login"
          noValidate
          onSubmit={handleSubmit}
          className="mt-5 space-y-4"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={usernameInputId} className="text-sm font-semibold text-charcoal">
              {t('login.usernameLabel')}
            </label>
            <input
              ref={usernameRef}
              id={usernameInputId}
              name="username"
              type="text"
              placeholder="e.g. staff01"
              autoFocus={autoFocusUsername}
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              required
              aria-invalid={Boolean(errorMessage && !username.trim()) || undefined}
              value={username}
              onChange={(e) => handleUsernameChange(e.target.value)}
              className="cs-input h-12 min-h-[48px] text-base"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={passwordInputId} className="text-sm font-semibold text-charcoal">
              {t('login.passwordLabel')}
            </label>
            <span id={warningTextId} className="visually-hidden">
              {t('login.showPasswordWarning')}
            </span>
            <div className="relative flex items-center">
              <input
                ref={passwordRef}
                id={passwordInputId}
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                enterKeyHint="done"
                required
                aria-invalid={Boolean(errorMessage && !password) || undefined}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMessage) setErrorMessage('');
                }}
                className="cs-input h-12 min-h-[48px] pr-14 text-base"
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-describedby={warningTextId}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-1 inline-flex h-11 w-11 items-center justify-center rounded-[8px] text-muted hover:bg-ivory hover:text-charcoal"
              >
                {showPassword ? (
                  <EyeOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Eye className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Stay signed in toggle */}
          <div className="rounded-[12px] border border-rule bg-cream px-3.5 py-2.5 space-y-0.5">
            <label
              htmlFor={stayInputId}
              className="inline-flex items-center gap-2.5 text-sm font-semibold text-charcoal"
            >
              <input
                id={stayInputId}
                name="staySignedIn"
                type="checkbox"
                checked={staySignedIn}
                onChange={(e) => {
                  setStayTouched(true);
                  setStaySignedIn(e.target.checked);
                }}
                className="h-5 w-5 rounded border-ruleStrong"
              />
              <span>{t('login.staySignedInLabel')}</span>
            </label>
            <p className="text-xs leading-relaxed text-muted">{t('login.staySignedInHint')}</p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="cs-btn-primary cs-press h-12 min-h-[48px] w-full px-5 text-base shadow-card disabled:opacity-60"
          >
            <span>{submitting ? t('login.submitting') : t('login.submit')}</span>
            {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </button>
        </form>

        <p className="mt-5 text-xs leading-relaxed text-muted">{t('login.needAccountNote')}</p>

        {/* Bottom Legal Policy Links (Opens LegalModal cleanly) */}
        <div className="mt-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-rule pt-3.5 text-xs text-muted">
          <button
            type="button"
            onClick={() => onOpenLegal?.('terms')}
            className="min-h-0 min-w-0 py-1 font-medium text-muted underline decoration-ruleStrong underline-offset-2 hover:text-forest"
          >
            Terms of Service
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onOpenLegal?.('privacy')}
            className="min-h-0 min-w-0 py-1 font-medium text-muted underline decoration-ruleStrong underline-offset-2 hover:text-forest"
          >
            Privacy Policy
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => onOpenLegal?.('collection')}
            className="min-h-0 min-w-0 py-1 font-medium text-muted underline decoration-ruleStrong underline-offset-2 hover:text-forest"
          >
            Notice at Collection
          </button>
        </div>
      </div>

      {/* Right Column: Calm Warm Ivory Editorial Context Panel (mirrors clean two-pane modal balance) */}
      <aside
        aria-label="CluckSense workspace overview"
        className="hidden flex-col justify-between border-l border-rule bg-ivory p-8 md:col-span-5 md:flex"
      >
        <div className="my-auto space-y-6 pt-6">
          <div className="space-y-2.5">
            <p className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-forest">
              <span className="h-px w-5 bg-forest" aria-hidden="true" />
              <span>MULTI-FARM ACCESS</span>
            </p>
            <h2 className="font-display text-2xl font-extrabold leading-[1.1] tracking-tight text-charcoal">
              Know where to <span className="text-forest">look first.</span>
            </h2>
          </div>

          <ol className="divide-y divide-rule border-y border-rule">
            {MODAL_HIGHLIGHTS.map((item) => (
              <li key={item.num} className="grid grid-cols-[1.75rem_1fr] items-start gap-3 py-3.5">
                <span className="pt-0.5 font-mono text-[11px] font-semibold text-forest">
                  {item.num}
                </span>
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-charcoal">{item.title}</p>
                  <p className="text-xs leading-relaxed text-muted">{item.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="space-y-1 border-t border-rule pt-4 text-[11px] leading-relaxed text-muted">
          <p className="font-semibold text-charcoal">CluckSense · Broiler Behavioral Monitoring</p>
          <p>{t('login.footerDisclaimer')}</p>
        </div>
      </aside>
    </div>
  );
}

/**
 * Native <dialog> Sign-In Modal opened over the Landing page.
 */
export function LoginModal({ open, onClose, onOpenLegal }) {
  const navigate = useNavigate();
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  function closeDialog() {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (typeof dialog.close === 'function') {
      dialog.close();
    } else {
      dialog.removeAttribute('open');
      onClose?.();
    }
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose?.();
    };

    dialog.addEventListener('close', handleClose);

    // Progressive enhancement light-dismiss fallback when `closedby` is unsupported (e.g. Safari)
    let handlePointerDown = null;
    let handlePointerUp = null;
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      handlePointerDown = (e) => {
        pressedOutside = isOutside(e);
      };
      handlePointerUp = (e) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', handlePointerDown);
      dialog.addEventListener('pointerup', handlePointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (handlePointerDown) dialog.removeEventListener('pointerdown', handlePointerDown);
      if (handlePointerUp) dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, [onClose]);

  function handleSignedIn(signedInUser) {
    closeDialog();
    navigate(signedInUser?.mustChangePassword ? '/change-password' : '/dashboard', {
      replace: true
    });
  }

  return (
    <dialog
      ref={dialogRef}
      {...{ closedby: 'any' }}
      aria-labelledby={titleId}
      style={{ '--dialog-max-width': '52rem' }}
      className="max-h-[92dvh] overflow-y-auto rounded-[24px] border border-rule bg-card p-0 text-charcoal shadow-window"
    >
      {open && (
        <SignInSplitCard
          headingId={titleId}
          autoFocusUsername
          onSuccess={handleSignedIn}
          onOpenLegal={onOpenLegal}
          onClose={closeDialog}
        />
      )}
    </dialog>
  );
}
