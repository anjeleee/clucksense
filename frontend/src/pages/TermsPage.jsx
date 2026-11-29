import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import { BrandMark, BrandWordmark } from '../components/BrandMark.jsx';
import { LEGAL_TABS, LEGAL_DOCUMENTS } from '../data/legalDocuments.js';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import { t } from '../i18n/index.js';

function resolveTabFromHash(hash) {
  const clean = (hash || '').replace(/^#/, '').toLowerCase();
  if (clean === 'privacy') return 'privacy';
  if (clean === 'collection' || clean === 'notice') return 'collection';
  return 'terms';
}

export function TermsPage() {
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(() => resolveTabFromHash(location.hash));
  const tabRefs = useRef([]);
  const tabUid = useId();

  useEffect(() => {
    if (location.hash) {
      setActiveTab(resolveTabFromHash(location.hash));
    }
  }, [location.hash]);

  const doc = LEGAL_DOCUMENTS[activeTab] || LEGAL_DOCUMENTS.terms;

  usePageMetadata({
    title: `${doc.title} | CluckSense`,
    description: doc.subtitle
  });

  function handleTabKeyDown(event, index) {
    let nextIndex = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % LEGAL_TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + LEGAL_TABS.length) % LEGAL_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = LEGAL_TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      setActiveTab(LEGAL_TABS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  return (
    <div className="min-h-dvh bg-ivory text-charcoal">
      {/* Clean Top Bar */}
      <header className="sticky top-0 z-20 border-b border-rule bg-ivory/95 px-4 py-3 sm:px-6 lg:px-10">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4">
          <Link to="/" className="inline-flex items-center gap-3 rounded-full py-0.5 pr-2">
            <BrandMark size="sm" priority decorative />
            <BrandWordmark className="text-xl" />
          </Link>

          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="cs-touch inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-semibold text-muted hover:bg-cream hover:text-charcoal"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to home</span>
            </Link>
            <Link to="/login" className="cs-btn-primary cs-press px-4 py-2 text-sm">
              {t('landing.signIn')}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 sm:py-16 lg:px-10">
        <div className="space-y-5 border-b border-rule pb-8">
          <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-forest">
            <span className="h-px w-6 bg-forest" aria-hidden="true" />
            <span>{doc.eyebrow}</span>
          </p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-charcoal sm:text-4xl lg:text-5xl">
            {doc.title}
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            {doc.subtitle}
          </p>
          <p className="font-mono text-xs text-muted">{doc.effectiveLine}</p>

          <div
            role="tablist"
            aria-label="CluckSense legal documents"
            className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pt-2"
          >
            {LEGAL_TABS.map((tab, idx) => {
              const selected = tab.id === activeTab;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${tabUid}-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className="cs-tab-pill flex-none px-4 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div role="tabpanel" aria-labelledby={`${tabUid}-tab-${activeTab}`}>
          {activeTab === 'terms' && (
            <div className="mt-8 flex items-start gap-3 rounded-[16px] border border-warningBorder bg-warningTint p-5 text-sm leading-relaxed text-charcoal">
              <AlertTriangle
                className="mt-0.5 h-5 w-5 shrink-0 text-warningText"
                aria-hidden="true"
              />
              <p>
                <strong className="font-semibold text-warningText">Important notice:</strong>{' '}
                {t('landing.disclaimer')}
              </p>
            </div>
          )}

          <ol className="mt-10 divide-y divide-rule border-y border-rule">
            {doc.sections.map((sec) => (
              <li key={sec.id} id={sec.id} className="py-8">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[3rem_1fr] sm:gap-6">
                  <span className="pt-1 font-mono text-sm font-semibold text-forest">
                    {sec.number}
                  </span>

                  <div className="space-y-3">
                    <h2 className="font-display text-xl font-bold text-charcoal sm:text-2xl">
                      {sec.title}
                    </h2>
                    {sec.paragraphs.map((para, idx) => (
                      <p key={idx} className="text-base leading-relaxed text-muted">
                        {para}
                      </p>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-rule bg-cream p-6">
          <div className="space-y-1">
            <p className="font-display text-base font-bold text-charcoal">
              Questions about accounts or data removal?
            </p>
            <p className="text-sm text-muted">
              Contact your assigned farm manager or the research team directly.
            </p>
          </div>
          <Link to="/login" className="cs-btn-primary cs-press px-5 py-2.5 text-sm">
            Continue to Sign in
          </Link>
        </div>
      </main>
    </div>
  );
}

export default TermsPage;
