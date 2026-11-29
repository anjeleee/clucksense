import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Lock, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { BrandMark } from '../components/BrandMark.jsx';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import { t } from '../i18n/index.js';

export function ChangePasswordPage() {
  const { user, loading, changePassword, signOut } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  usePageMetadata({
    title: 'Change Password | CluckSense',
    description: 'Set a new password of at least 10 characters before opening your CluckSense workspace.'
  });

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-ivory text-base text-muted">
        {t('app.loadingSession')}
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (newPassword.length < 10) {
      setError('Your new password must be at least 10 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to update password. Please check your temporary password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="cs-hero-surface flex min-h-dvh flex-col justify-center px-4 py-8 text-charcoal">
      <main className="mx-auto w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div className="inline-flex items-center gap-3">
            <BrandMark size="md" priority decorative />
            <span className="font-display text-lg font-bold text-charcoal">{t('app.name')}</span>
          </div>
          <button
            type="button"
            onClick={() => signOut()}
            className="cs-btn-secondary px-3.5 py-2 text-sm"
          >
            <LogOut className="h-4 w-4 text-warningText" aria-hidden="true" />
            <span>{t('app.signOut')}</span>
          </button>
        </div>

        <div className="cs-window-frame p-6 sm:p-8">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-warningBorder bg-warningTint px-3 py-1 font-mono text-xs font-semibold text-charcoal">
              <Lock className="h-3.5 w-3.5 text-warningText" aria-hidden="true" />
              <span>FIRST SIGN-IN REQUIRED</span>
            </div>
            <h1 className="font-display text-2xl font-bold text-charcoal">
              Set your new password
            </h1>
            <p className="text-sm leading-relaxed text-muted">
              Account <code className="font-mono font-semibold text-charcoal">{user.username}</code> uses a temporary
              password. Choose a private password of at least 10 characters to continue.
            </p>
          </div>

          <div aria-live="assertive" aria-atomic="true" className="mt-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[10px] border border-warningBorder bg-warningTint px-3.5 py-3 text-sm font-medium text-charcoal"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warningText" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <form method="post" onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cp-current" className="text-sm font-semibold text-charcoal">
                Temporary or current password
              </label>
              <input
                id="cp-current"
                name="currentPassword"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="cs-input h-12 min-h-[48px]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="cp-new" className="text-sm font-semibold text-charcoal">
                New password (at least 10 characters)
              </label>
              <input
                id="cp-new"
                name="newPassword"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={10}
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="cs-input h-12 min-h-[48px]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="cp-confirm" className="text-sm font-semibold text-charcoal">
                Confirm new password
              </label>
              <input
                id="cp-confirm"
                name="confirmPassword"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={10}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="cs-input h-12 min-h-[48px]"
              />
            </div>

            <button
              type="button"
              aria-pressed={showPasswords}
              onClick={() => setShowPasswords((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-[8px] px-2.5 py-1.5 text-sm font-semibold text-muted hover:bg-ivory hover:text-charcoal"
            >
              {showPasswords ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{showPasswords ? 'Hide passwords' : 'Show passwords'}</span>
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="cs-btn-primary cs-press h-12 min-h-[48px] w-full px-4 text-base disabled:opacity-60"
            >
              {submitting ? 'Saving password...' : 'Update password and continue'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}

export default ChangePasswordPage;
