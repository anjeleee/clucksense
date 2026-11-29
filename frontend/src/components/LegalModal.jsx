import React, { useEffect, useId, useRef } from 'react';
import { X, AlertTriangle, ArrowLeft } from 'lucide-react';
import { LEGAL_TABS, LEGAL_DOCUMENTS } from '../data/legalDocuments.js';
import { t } from '../i18n/index.js';

/**
 * Native <dialog> modal displaying Terms of Service, Privacy Policy, and Notice at Collection
 * in a clean tabbed sheet so users can read policies without leaving the current view.
 */
export function LegalModal({
  open,
  activeTab = 'terms',
  onTabChange,
  onClose,
  onBackToSignIn = null
}) {
  const dialogRef = useRef(null);
  const tabRefs = useRef([]);
  const scrollBodyRef = useRef(null);
  const titleId = useId();
  const tabUid = useId();

  const currentTabId = LEGAL_DOCUMENTS[activeTab] ? activeTab : 'terms';
  const doc = LEGAL_DOCUMENTS[currentTabId];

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

  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [currentTabId, open]);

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
      onTabChange?.(LEGAL_TABS[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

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

  return (
    <dialog
      ref={dialogRef}
      {...{ closedby: 'any' }}
      aria-labelledby={titleId}
      style={{ '--dialog-max-width': '46rem' }}
      className="rounded-[22px] border border-rule bg-card p-0 text-charcoal shadow-window"
    >
      {open && (
        <div>
          {/* Sticky Top Header + 3 Policy Tabs */}
          <div className="sticky top-0 z-10 border-b border-rule bg-ivory px-5 pt-5 pb-4 sm:px-7">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-forest">
                  {doc.eyebrow}
                </p>
                <h1
                  id={titleId}
                  className="font-display text-2xl font-extrabold tracking-tight text-charcoal sm:text-3xl"
                >
                  {doc.title}
                </h1>
              </div>

              <button
                type="button"
                onClick={closeDialog}
                aria-label="Close legal policy dialog"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-rule bg-card text-muted hover:bg-cream hover:text-charcoal"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div
              role="tablist"
              aria-label="CluckSense legal documents"
              className="mt-4 flex flex-nowrap items-center gap-1.5 overflow-x-auto"
            >
              {LEGAL_TABS.map((tab, idx) => {
                const selected = tab.id === currentTabId;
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
                    onClick={() => onTabChange?.(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className="cs-tab-pill flex-none px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Document Body */}
          <div
            ref={scrollBodyRef}
            role="tabpanel"
            aria-labelledby={`${tabUid}-tab-${currentTabId}`}
            className="flex-1 overflow-y-auto px-5 py-6 sm:px-7"
          >
            <p className="text-sm leading-relaxed text-muted sm:text-base">{doc.subtitle}</p>
            <p className="mt-2 font-mono text-[11px] text-muted">{doc.effectiveLine}</p>

            {currentTabId === 'terms' && (
              <div className="mt-5 flex items-start gap-2.5 rounded-[14px] border border-warningBorder bg-warningTint p-4 text-xs leading-relaxed text-charcoal sm:text-sm">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-warningText"
                  aria-hidden="true"
                />
                <p>
                  <strong className="font-semibold text-warningText">Important notice:</strong>{' '}
                  {t('landing.disclaimer')}
                </p>
              </div>
            )}

            <ol className="mt-6 divide-y divide-rule border-y border-rule">
              {doc.sections.map((sec) => (
                <li key={sec.id} className="py-6">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2.5rem_1fr] sm:gap-5">
                    <span className="pt-0.5 font-mono text-xs font-semibold text-forest">
                      {sec.number}
                    </span>
                    <div className="space-y-2">
                      <h2 className="font-display text-base font-bold text-charcoal sm:text-lg">
                        {sec.title}
                      </h2>
                      {sec.paragraphs.map((para, idx) => (
                        <p key={idx} className="text-sm leading-relaxed text-muted">
                          {para}
                        </p>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* Clean Modal Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule bg-ivory px-5 py-3.5 sm:px-7">
            {onBackToSignIn ? (
              <button
                type="button"
                onClick={onBackToSignIn}
                className="cs-touch inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-forest hover:bg-cream"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back to Sign in</span>
              </button>
            ) : (
              <span className="text-xs font-medium text-muted">{t('landing.disclaimer')}</span>
            )}

            <button
              type="button"
              onClick={closeDialog}
              className="cs-btn-primary cs-press px-5 py-2 text-sm"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
