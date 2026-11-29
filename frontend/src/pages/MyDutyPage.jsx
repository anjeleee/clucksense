import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, withFarmQuery } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import {
  PageHeader,
  StatusBadge,
  InlineNotice,
  LoadingCard
} from '../components/ui.jsx';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import { SAMPLE_SMS } from '../data/landingSampleData.ts';
import { t } from '../i18n/index.js';

export function MyDutyPage() {
  const { user, activeFarmId, isSuperAdmin } = useAuth();
  const canViewSmsSummary = user?.role === 'manager' || user?.role === 'super_admin';

  const [duty, setDuty] = useState(null);
  const [smsPrefs, setSmsPrefs] = useState({
    hasMobile: false,
    mobileMasked: null,
    smsOptIn: false
  });
  const [mobileInput, setMobileInput] = useState('');
  const [editingMobile, setEditingMobile] = useState(false);
  const [smsSummary, setSmsSummary] = useState(null);

  const [loading, setLoading] = useState(!isSuperAdmin);
  const [savingDuty, setSavingDuty] = useState(false);
  const [savingSms, setSavingSms] = useState(false);
  const [smsNotice, setSmsNotice] = useState('');
  const [error, setError] = useState('');

  usePageMetadata({
    title: 'My Duty & SMS Notifications | CluckSense'
  });

  const loadData = useCallback(async () => {
    setError('');
    if (!isSuperAdmin) {
      setLoading(true);
      try {
        const [dutyRes, smsRes] = await Promise.all([
          apiRequest('/api/me/duty'),
          apiRequest('/api/me/sms').catch(() => ({
            hasMobile: false,
            mobileMasked: null,
            smsOptIn: false
          }))
        ]);
        setDuty(dutyRes);
        setSmsPrefs({
          hasMobile: Boolean(smsRes?.hasMobile),
          mobileMasked: smsRes?.mobileMasked || null,
          smsOptIn: Boolean(smsRes?.smsOptIn)
        });
      } catch (err) {
        setError(err.message || 'Unable to load your duty status.');
      } finally {
        setLoading(false);
      }
    } else {
      setLoading(false);
    }

    if (canViewSmsSummary) {
      try {
        const statsUrl = activeFarmId
          ? withFarmQuery('/api/stats/alerts-by-camera', activeFarmId)
          : '/api/stats/alerts-by-camera';
        const stats = await apiRequest(statsUrl);
        if (stats?.smsSummary) {
          setSmsSummary(stats.smsSummary);
        }
      } catch {
        setSmsSummary(null);
      }
    }
  }, [activeFarmId, canViewSmsSummary, isSuperAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleDutyToggle(event) {
    const nextValue = event.target.checked;
    setSavingDuty(true);
    setError('');
    try {
      const updated = await apiRequest('/api/me/duty', {
        method: 'PUT',
        body: { onDuty: nextValue }
      });
      setDuty(updated);
    } catch (err) {
      setError(err.message || 'Unable to update your duty status.');
    } finally {
      setSavingDuty(false);
    }
  }

  async function handleSmsOptInToggle(event) {
    const nextOptIn = event.target.checked;
    setSavingSms(true);
    setError('');
    setSmsNotice('');
    try {
      const updated = await apiRequest('/api/me/sms', {
        method: 'PUT',
        body: { smsOptIn: nextOptIn }
      });
      setSmsPrefs({
        hasMobile: Boolean(updated.hasMobile),
        mobileMasked: updated.mobileMasked || null,
        smsOptIn: Boolean(updated.smsOptIn)
      });
      setSmsNotice(
        updated.smsOptIn
          ? 'SMS alerts turned on for your on-duty shifts.'
          : 'You opted out of SMS alerts. You will not receive SMS notifications.'
      );
    } catch (err) {
      setError(err.message || 'Unable to update your SMS preference.');
    } finally {
      setSavingSms(false);
    }
  }

  async function handleSaveMobile(event) {
    event.preventDefault();
    const trimmed = mobileInput.trim();
    if (!trimmed) {
      setError('Enter a Philippine mobile number (e.g. 09171234567) to save.');
      return;
    }

    setSavingSms(true);
    setError('');
    setSmsNotice('');
    try {
      const updated = await apiRequest('/api/me/sms', {
        method: 'PUT',
        body: { mobileNumber: trimmed, smsOptIn: true }
      });
      setSmsPrefs({
        hasMobile: Boolean(updated.hasMobile),
        mobileMasked: updated.mobileMasked || null,
        smsOptIn: Boolean(updated.smsOptIn)
      });
      setMobileInput('');
      setEditingMobile(false);
      setSmsNotice(
        `Mobile number encrypted and saved as ${updated.mobileMasked}. SMS alerts are now enabled for your on-duty shifts.`
      );
    } catch (err) {
      setError(err.message || 'Unable to save mobile number.');
    } finally {
      setSavingSms(false);
    }
  }

  async function handleRemoveMobile() {
    setSavingSms(true);
    setError('');
    setSmsNotice('');
    try {
      const updated = await apiRequest('/api/me/sms', {
        method: 'PUT',
        body: { mobileNumber: null, smsOptIn: false }
      });
      setSmsPrefs({
        hasMobile: Boolean(updated.hasMobile),
        mobileMasked: updated.mobileMasked || null,
        smsOptIn: Boolean(updated.smsOptIn)
      });
      setMobileInput('');
      setEditingMobile(false);
      setSmsNotice('Your mobile number has been removed and SMS alerts are turned off.');
    } catch (err) {
      setError(err.message || 'Unable to remove mobile number.');
    } finally {
      setSavingSms(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="04 // DUTY & SMS NOTIFICATIONS"
        title={t('duty.title')}
        subtitle={t('duty.subtitle')}
      />

      {smsNotice && <InlineNotice tone="success">{smsNotice}</InlineNotice>}
      {error && <InlineNotice tone="error">{error}</InlineNotice>}

      {isSuperAdmin ? (
        <div className="cs-card p-6 text-base text-muted">{t('duty.superAdminNote')}</div>
      ) : loading ? (
        <LoadingCard message="Loading today's duty and SMS settings..." />
      ) : (
        /* Unified Shift & Optional SMS Settings Card (No redundant nested boxes or disabled checkboxes) */
        <section aria-labelledby="duty-card-heading" className="cs-card overflow-hidden">
          {duty && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-cream px-5 py-4 sm:px-6">
              <div>
                <h2 id="duty-card-heading" className="text-base font-bold text-charcoal">
                  Today · <span className="font-mono">{duty.dutyDate}</span>
                </h2>
                <p className="text-xs text-muted">
                  Account:{' '}
                  <code className="font-mono font-semibold text-charcoal">{user?.username}</code>
                </p>
              </div>

              <StatusBadge tone={duty.onDuty ? 'ok' : 'neutral'} pulse={Boolean(duty.onDuty)}>
                {duty.onDuty ? t('duty.statusOnDuty') : t('duty.statusOffDuty')}
              </StatusBadge>
            </div>
          )}

          <div className="divide-y divide-rule bg-card">
            {/* Row 1: Daily Shift Status */}
            {duty && (
              <div className="px-5 py-5 sm:px-6">
                <label
                  htmlFor="my-duty-toggle"
                  className="flex w-full cursor-pointer items-center justify-between gap-4 text-base font-semibold text-charcoal"
                >
                  <div className="space-y-0.5">
                    <span className="block">{t('duty.toggleLabel')}</span>
                    <span className="block text-xs font-normal text-muted">
                      Marks you active for today&apos;s shift in Asia/Manila time.
                    </span>
                  </div>
                  <input
                    id="my-duty-toggle"
                    name="onDuty"
                    type="checkbox"
                    role="switch"
                    checked={Boolean(duty.onDuty)}
                    disabled={savingDuty}
                    onChange={handleDutyToggle}
                    className="cs-switch"
                  />
                </label>
              </div>
            )}

            {/* Row 2: Self-Service Optional SMS Alerts */}
            <div className="space-y-4 px-5 py-5 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-charcoal">Optional SMS Alerts</h3>
                  <p className="mt-0.5 text-xs text-muted">
                    {smsPrefs.hasMobile
                      ? 'You can pause SMS notifications anytime or remove your number completely.'
                      : 'Completely voluntary: add your mobile number only if you want SMS alerts while on duty.'}
                  </p>
                </div>
                <StatusBadge tone={smsPrefs.smsOptIn ? 'ok' : 'neutral'}>
                  {smsPrefs.smsOptIn
                    ? 'SMS active'
                    : smsPrefs.hasMobile
                      ? 'SMS paused'
                      : 'Not set up'}
                </StatusBadge>
              </div>

              {smsPrefs.hasMobile ? (
                <div className="space-y-4">
                  {/* Active Opt-In / Opt-Out Switch (only shown once a number exists) */}
                  <label
                    htmlFor="my-sms-optin-toggle"
                    className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-[12px] border border-rule bg-ivory px-4 py-3.5 text-sm font-semibold text-charcoal"
                  >
                    <div className="space-y-0.5">
                      <span className="block">Receive SMS alerts when I am on duty</span>
                      <span className="block font-mono text-xs font-normal text-muted">
                        Saved number: {smsPrefs.mobileMasked}
                      </span>
                    </div>
                    <input
                      id="my-sms-optin-toggle"
                      name="smsOptIn"
                      type="checkbox"
                      role="switch"
                      checked={Boolean(smsPrefs.smsOptIn)}
                      disabled={savingSms}
                      onChange={handleSmsOptInToggle}
                      className="cs-switch"
                    />
                  </label>

                  {/* Clean Change / Remove Inline Actions */}
                  {editingMobile ? (
                    <form method="post" onSubmit={handleSaveMobile} className="space-y-2.5">
                      <label htmlFor="my-mobile-input" className="block text-xs font-semibold text-charcoal">
                        New mobile number
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          id="my-mobile-input"
                          name="mobileNumber"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          placeholder="09171234567"
                          value={mobileInput}
                          onChange={(e) => setMobileInput(e.target.value)}
                          className="cs-input font-mono text-sm sm:flex-1"
                        />
                        <button
                          type="submit"
                          disabled={savingSms}
                          className="cs-btn-primary px-5 py-2.5 text-sm disabled:opacity-60"
                        >
                          {savingSms ? 'Saving...' : 'Update number'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMobile(false);
                            setMobileInput('');
                          }}
                          className="cs-btn-secondary px-4 py-2.5 text-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <button
                        type="button"
                        onClick={() => setEditingMobile(true)}
                        className="min-h-0 min-w-0 font-semibold text-forest underline underline-offset-2 hover:opacity-80"
                      >
                        Change number
                      </button>
                      <button
                        type="button"
                        disabled={savingSms}
                        onClick={handleRemoveMobile}
                        className="min-h-0 min-w-0 font-semibold text-warningText underline underline-offset-2 hover:opacity-80 disabled:opacity-50"
                      >
                        Remove my number
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <form method="post" onSubmit={handleSaveMobile} className="space-y-2">
                  <label htmlFor="my-mobile-input" className="block text-xs font-semibold text-charcoal">
                    Add your mobile number (optional)
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="my-mobile-input"
                      name="mobileNumber"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="09171234567"
                      value={mobileInput}
                      onChange={(e) => setMobileInput(e.target.value)}
                      className="cs-input font-mono text-sm sm:flex-1"
                    />
                    <button
                      type="submit"
                      disabled={savingSms}
                      className="cs-btn-primary px-5 py-2.5 text-sm disabled:opacity-60"
                    >
                      {savingSms ? 'Saving...' : 'Save & opt in'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Real SMS Delivery Status Strip (Managers & Super Admins ONLY) */}
      {canViewSmsSummary && smsSummary && (
        <section aria-labelledby="sms-delivery-heading" className="cs-card overflow-hidden">
          <div className="border-b border-rule bg-cream px-5 py-3.5">
            <h2 id="sms-delivery-heading" className="text-sm font-bold text-charcoal">
              Farm SMS Delivery Overview
            </h2>
            <p className="text-xs text-muted">
              Live delivery totals recorded for this farm across sent, skipped, and failed dispatches.
            </p>
          </div>
          <div className="grid grid-cols-1 divide-y divide-rule sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-4 space-y-1">
              <span className="text-xs font-semibold text-forest">Delivered (Sent)</span>
              <p className="font-mono text-2xl font-bold text-charcoal">{smsSummary.sent}</p>
            </div>
            <div className="p-4 space-y-1">
              <span className="text-xs font-semibold text-muted">
                Skipped (Guardrail / Off duty)
              </span>
              <p className="font-mono text-2xl font-bold text-charcoal">{smsSummary.skipped}</p>
            </div>
            <div className="p-4 space-y-1 bg-warningTint/45">
              <span className="text-xs font-semibold text-warningText">Failed Delivery</span>
              <p className="font-mono text-2xl font-bold text-charcoal">{smsSummary.failed}</p>
            </div>
          </div>
        </section>
      )}

      {/* SMS Alert Format Preview & Privacy Explanation */}
      <section aria-labelledby="sms-note-heading" className="cs-card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
          <h2 id="sms-note-heading" className="text-base font-bold text-charcoal">
            {t('duty.smsInfoTitle')}
          </h2>
          <span className="rounded-full border border-rule bg-cream px-2.5 py-0.5 font-mono text-[11px] font-semibold text-muted">
            Sample SMS format
          </span>
        </div>

        <div className="rounded-[14px] border border-rule bg-ivory p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-charcoal">{SAMPLE_SMS.senderLabel}</span>
            <span className="font-mono text-muted">{SAMPLE_SMS.timeLabel} PHT</span>
          </div>
          <div className="rounded-[12px] border border-rule bg-card px-3.5 py-3 text-sm font-medium leading-relaxed text-charcoal shadow-card">
            {SAMPLE_SMS.message}
          </div>
        </div>

        <p className="text-sm leading-relaxed text-muted">{t('duty.smsInfoBody')}</p>

        <p className="rounded-[12px] border border-rule bg-sageSoft px-3.5 py-2.5 text-xs font-medium text-charcoal">
          Adding a mobile number is completely optional. Numbers are encrypted with AES-256-GCM at
          rest, shown masked after saving, and never visible to farm managers. You can opt out or
          remove your own number here anytime.
        </p>
      </section>
    </div>
  );
}

export default MyDutyPage;
