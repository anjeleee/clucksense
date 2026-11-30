import React, { useId, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { ConnectionBanner } from '../components/ConnectionBanner.jsx';
import { SignInSplitCard } from '../components/LoginModal.jsx';
import { LegalModal } from '../components/LegalModal.jsx';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import { useAppInstall } from '../hooks/useAppInstall.js';
import { t } from '../i18n/index.js';

/**
 * Standalone /login route fallback (used for direct URL visits, bookmarks, auth redirects,
 * and installed mobile app launch when signed out).
 */
export function LoginPage() {
  const { user, loading } = useAuth();
  const { isStandalone } = useAppInstall();
  const [legalTab, setLegalTab] = useState(null);
  const headingId = useId();

  usePageMetadata({
    title: 'Sign in | CluckSense',
    description:
      'Sign in to CluckSense with the username and password from your farm manager or the research team.'
  });

  if (!loading && user) {
    return (
      <Navigate to={user.mustChangePassword ? '/change-password' : '/dashboard'} replace />
    );
  }

  return (
    <div
      className={`flex min-h-dvh flex-col text-charcoal ${
        isStandalone ? 'cs-standalone-screen bg-card sm:bg-ivory' : 'bg-ivory'
      }`}
    >
      <ConnectionBanner requireSocket={false} />

      <main
        className={`mx-auto flex w-full max-w-[56rem] flex-1 flex-col justify-center ${
          isStandalone ? 'px-0 py-4 sm:px-6 sm:py-10' : 'px-4 py-8 sm:px-6 sm:py-12'
        }`}
      >
        {!isStandalone && (
          <div className="mb-4 flex items-center justify-between gap-3">
            <Link
              to="/"
              className="cs-touch inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-muted hover:bg-cream hover:text-charcoal"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{t('login.backToHome')}</span>
            </Link>
          </div>
        )}

        {isStandalone && (
          <div className="mb-2 flex items-center justify-center px-6 sm:mb-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-sageSoft px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-forest">
              <span className="h-1.5 w-1.5 rounded-full bg-forest" aria-hidden="true" />
              <span>CluckSense Mobile App</span>
            </span>
          </div>
        )}

        <div
          className={
            isStandalone
              ? 'overflow-hidden bg-card sm:rounded-[24px] sm:border sm:border-rule sm:shadow-window'
              : 'overflow-hidden rounded-[24px] border border-rule bg-card shadow-window'
          }
        >
          <SignInSplitCard
            headingId={headingId}
            autoFocusUsername
            onOpenLegal={(tab) => setLegalTab(tab)}
          />
        </div>

        <p className="mt-5 px-4 text-center text-xs font-medium text-muted md:hidden">
          {t('login.footerDisclaimer')}
        </p>
      </main>

      <LegalModal
        open={Boolean(legalTab)}
        activeTab={legalTab || 'terms'}
        onTabChange={setLegalTab}
        onClose={() => setLegalTab(null)}
      />
    </div>
  );
}

export default LoginPage;
