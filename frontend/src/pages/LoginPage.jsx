import React, { useId, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { ConnectionBanner } from '../components/ConnectionBanner.jsx';
import { SignInSplitCard } from '../components/LoginModal.jsx';
import { LegalModal } from '../components/LegalModal.jsx';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import { t } from '../i18n/index.js';

/**
 * Standalone /login route fallback (used for direct URL visits, bookmarks, and auth redirects).
 * Renders the exact same split Sign-In card used inside the Landing page LoginModal,
 * with in-place LegalModal sheets for Terms of Service, Privacy Policy, and Notice at Collection.
 */
export function LoginPage() {
  const { user, loading } = useAuth();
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
    <div className="flex min-h-dvh flex-col bg-ivory text-charcoal">
      <ConnectionBanner requireSocket={false} />

      <main className="mx-auto flex w-full max-w-[56rem] flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Link
            to="/"
            className="cs-touch inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-muted hover:bg-cream hover:text-charcoal"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('login.backToHome')}</span>
          </Link>
        </div>

        <div className="overflow-hidden rounded-[24px] border border-rule bg-card shadow-window">
          <SignInSplitCard
            headingId={headingId}
            autoFocusUsername
            onOpenLegal={(tab) => setLegalTab(tab)}
          />
        </div>

        <p className="mt-5 text-center text-xs font-medium text-muted md:hidden">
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
