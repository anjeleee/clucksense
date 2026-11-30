import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { apiRequest, withFarmQuery } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFarmSocketEvent } from '../context/SocketContext.jsx';
import { BehaviorBadge } from '../components/BehaviorBadge.jsx';
import { WarningBanner } from '../components/WarningBanner.jsx';
import { ModalDialog } from '../components/ModalDialog.jsx';
import {
  AlertSnapshotView,
  CheckStatusBadge,
  FlaggedPenMapSvg
} from '../components/FlaggedChickenCard.jsx';
import {
  PageHeader,
  StatusBadge,
  InlineNotice,
  LoadingCard,
  EmptyState
} from '../components/ui.jsx';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import {
  BEHAVIOR_INFO,
  BEHAVIOR_TYPES,
  CHECK_STATUS_INFO,
  CHECK_STATUS_TYPES,
  POSSIBLE_ANOMALY_TEXT
} from '../constants/domain.js';
import { formatManilaDateTime } from '../utils/manilaTime.js';
import { t } from '../i18n/index.js';

const STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All alerts' },
  { value: 'new', label: 'New' },
  { value: 'checking', label: 'Checking' },
  { value: 'checked', label: 'Checked' }
];

function formatLastKnownLocation(alert) {
  const place = alert.locationLabel || alert.cameraName || 'Pen';
  if (alert.lastKnownX !== null && alert.lastKnownY !== null) {
    return {
      place,
      coords: `(${Number(alert.lastKnownX).toFixed(2)}, ${Number(alert.lastKnownY).toFixed(2)})`
    };
  }
  return { place, coords: null };
}

export function AlertsPage() {
  const { activeFarmId } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedAlertId = searchParams.get('alert') || '';

  const captionId = useId();
  const checkFormHeadingId = useId();
  const checkNoteId = useId();

  usePageMetadata({
    title: 'Behavioral Alerts | CluckSense'
  });

  const [cameras, setCameras] = useState([]);
  const [checkStatusFilter, setCheckStatusFilter] = useState('');
  const [behaviorFilter, setBehaviorFilter] = useState('');
  const [cameraFilter, setCameraFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    checkStatus: '',
    behaviorType: '',
    cameraId: '',
    date: ''
  });

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [alerts, setAlerts] = useState([]);
  const [total, setTotal] = useState(0);
  const [uncheckedTotal, setUncheckedTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedAlert, setSelectedAlert] = useState(null);
  const [draftStatus, setDraftStatus] = useState('new');
  const [draftNote, setDraftNote] = useState('');
  const [savingCheck, setSavingCheck] = useState(false);
  const [checkFeedback, setCheckFeedback] = useState(null);
  const [pageFeedback, setPageFeedback] = useState('');
  const handledDeepLinkRef = useRef('');

  const openAlertModal = useCallback((alert) => {
    setSelectedAlert(alert);
    setDraftStatus(alert.checkStatus || 'new');
    setDraftNote(alert.checkNote || '');
    setCheckFeedback(null);
  }, []);

  const closeAlertModal = useCallback(() => {
    setSelectedAlert(null);
    setCheckFeedback(null);
    if (searchParams.get('alert')) {
      const next = new URLSearchParams(searchParams);
      next.delete('alert');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!activeFarmId) return;
    apiRequest(withFarmQuery('/api/cameras', activeFarmId))
      .then((res) => setCameras(res.cameras || []))
      .catch(() => setCameras([]));
  }, [activeFarmId]);

  const loadAlerts = useCallback(async () => {
    if (!activeFarmId) {
      setAlerts([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        farmId: activeFarmId,
        page: String(page),
        limit: '15'
      });
      if (appliedFilters.checkStatus) params.set('checkStatus', appliedFilters.checkStatus);
      if (appliedFilters.behaviorType) params.set('behaviorType', appliedFilters.behaviorType);
      if (appliedFilters.cameraId) params.set('cameraId', appliedFilters.cameraId);
      if (appliedFilters.date) params.set('date', appliedFilters.date);

      const res = await apiRequest(`/api/alerts?${params.toString()}`);
      const list = res.alerts || [];
      setAlerts(list);
      setTotal(res.total || 0);
      setUncheckedTotal(
        res.uncheckedTotal ??
          list.filter((item) => (item.checkStatus || 'new') !== 'checked').length
      );
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      setError(err.message || 'Failed to load alerts.');
    } finally {
      setLoading(false);
    }
  }, [activeFarmId, appliedFilters, page]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  // Open deep-linked alert modal from Live Monitoring (?alert=<id>) once per link
  useEffect(() => {
    if (!requestedAlertId) {
      handledDeepLinkRef.current = '';
      return;
    }
    if (!activeFarmId || handledDeepLinkRef.current === requestedAlertId) return;

    const matchInList = alerts.find((a) => a.id === requestedAlertId);
    if (matchInList) {
      handledDeepLinkRef.current = requestedAlertId;
      openAlertModal(matchInList);
      return;
    }

    let cancelled = false;
    apiRequest(withFarmQuery(`/api/alerts/${encodeURIComponent(requestedAlertId)}`, activeFarmId))
      .then((res) => {
        if (!cancelled && res.alert) {
          handledDeepLinkRef.current = requestedAlertId;
          openAlertModal(res.alert);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [requestedAlertId, activeFarmId, alerts, openAlertModal]);

  useFarmSocketEvent('alert:new', ({ alert }) => {
    if (!alert || alert.farmId !== activeFarmId) return;
    setUncheckedTotal((c) => c + 1);
    if (page === 1) {
      loadAlerts();
    }
  });

  useFarmSocketEvent('alert:updated', ({ alert }) => {
    if (!alert || alert.farmId !== activeFarmId) return;
    setAlerts((prev) => {
      const existing = prev.find((item) => item.id === alert.id);
      if (existing) {
        const wasChecked = (existing.checkStatus || 'new') === 'checked';
        const isNowChecked = (alert.checkStatus || 'new') === 'checked';
        if (wasChecked !== isNowChecked) {
          setUncheckedTotal((c) => Math.max(0, c + (isNowChecked ? -1 : 1)));
        }
      }
      return prev.map((item) => (item.id === alert.id ? { ...item, ...alert } : item));
    });

    setSelectedAlert((prev) => {
      if (!prev || prev.id !== alert.id) return prev;
      return { ...prev, ...alert };
    });

    if (appliedFilters.checkStatus) {
      loadAlerts();
    }
  });

  function handleSelectStatusTab(nextStatus) {
    setCheckStatusFilter(nextStatus);
    setPage(1);
    setAppliedFilters((prev) => ({
      ...prev,
      checkStatus: nextStatus
    }));
  }

  function handleFilterSubmit(e) {
    e.preventDefault();
    setPage(1);
    setAppliedFilters({
      checkStatus: checkStatusFilter,
      behaviorType: behaviorFilter,
      cameraId: cameraFilter,
      date: dateFilter
    });
  }

  function handleResetFilters() {
    setCheckStatusFilter('');
    setBehaviorFilter('');
    setCameraFilter('');
    setDateFilter('');
    setPage(1);
    setAppliedFilters({ checkStatus: '', behaviorType: '', cameraId: '', date: '' });
  }

  async function handleSaveCheck(e) {
    e.preventDefault();
    if (!selectedAlert || savingCheck) return;

    setSavingCheck(true);
    setCheckFeedback(null);
    try {
      const res = await apiRequest(
        withFarmQuery(`/api/alerts/${encodeURIComponent(selectedAlert.id)}/check`, activeFarmId),
        {
          method: 'PUT',
          body: {
            status: draftStatus,
            note: draftNote.trim() ? draftNote.trim() : null
          }
        }
      );

      const updated = res.alert;
      if (updated) {
        const wasChecked = (selectedAlert.checkStatus || 'new') === 'checked';
        const isNowChecked = (updated.checkStatus || 'new') === 'checked';
        if (wasChecked !== isNowChecked) {
          setUncheckedTotal((c) => Math.max(0, c + (isNowChecked ? -1 : 1)));
        }

        setAlerts((prev) =>
          prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
        );
        if (appliedFilters.checkStatus && appliedFilters.checkStatus !== updated.checkStatus) {
          loadAlerts();
        }

        const statusLabel = CHECK_STATUS_INFO[updated.checkStatus || 'new']?.label || 'Updated';
        setPageFeedback(
          `Team check status saved: Track #${updated.trackId} marked ${statusLabel} and shared with your farm shift.`
        );
      } else {
        setPageFeedback('Team check status saved and shared with your farm shift.');
      }

      // Close modal immediately after saving so mobile keyboard & dialog dismiss cleanly
      closeAlertModal();
    } catch (err) {
      setCheckFeedback({
        tone: 'error',
        message: err.message || 'Unable to save alert check status.'
      });
    } finally {
      setSavingCheck(false);
    }
  }

  const selectedInfo = selectedAlert
    ? BEHAVIOR_INFO[selectedAlert.behaviorType] || BEHAVIOR_INFO.unclassified
    : null;
  const relatedTrackAlerts = selectedAlert
    ? alerts.filter(
        (a) =>
          a.id !== selectedAlert.id &&
          a.cameraId === selectedAlert.cameraId &&
          a.trackId === selectedAlert.trackId
      )
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="02 // ALERT MANAGEMENT"
        title={t('alerts.title')}
        subtitle={t('alerts.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={uncheckedTotal > 0 ? 'warning' : 'ok'}>
              {uncheckedTotal} {uncheckedTotal === 1 ? 'needs check' : 'need check'}
            </StatusBadge>
            <StatusBadge tone="neutral">
              {total} {total === 1 ? 'matching warning' : 'matching warnings'}
            </StatusBadge>
          </div>
        }
      />

      <WarningBanner />

      {/* Quick Team Check Status Filter Bar + Detailed Filter Form */}
      <div role="search" aria-label="Filter behavioral alerts" className="cs-card space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
          <div
            role="group"
            aria-label="Filter by team check status"
            className="flex flex-wrap items-center gap-2"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => {
              const active = appliedFilters.checkStatus === opt.value;
              const statusSpec = opt.value ? CHECK_STATUS_INFO[opt.value] : null;
              return (
                <button
                  key={opt.value || 'all'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectStatusTab(opt.value)}
                  className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                    active
                      ? 'border-forest bg-sage text-charcoal shadow-card'
                      : 'border-rule bg-card text-muted hover:bg-cream hover:text-charcoal'
                  }`}
                >
                  {statusSpec && (
                    <span
                      className={`h-2 w-2 rounded-full ${statusSpec.dotClass}`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted">
            Any farm staff member or manager can mark status and leave a shift handoff note.
          </p>
        </div>

        <form
          method="get"
          action="/api/alerts"
          aria-label="Filter alerts by date, camera, and behavior"
          onSubmit={handleFilterSubmit}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="filter-date" className="text-xs font-semibold text-muted">
              {t('alerts.dateLabel')}
            </label>
            <input
              id="filter-date"
              name="date"
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="cs-input font-mono text-sm"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="filter-camera" className="text-xs font-semibold text-muted">
              {t('alerts.cameraLabel')}
            </label>
            <select
              id="filter-camera"
              name="cameraId"
              value={cameraFilter}
              onChange={(e) => setCameraFilter(e.target.value)}
              className="cs-input text-sm"
            >
              <option value="">{t('alerts.allCameras')}</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="filter-behavior" className="text-xs font-semibold text-muted">
              {t('alerts.behaviorLabel')}
            </label>
            <select
              id="filter-behavior"
              name="behaviorType"
              value={behaviorFilter}
              onChange={(e) => setBehaviorFilter(e.target.value)}
              className="cs-input text-sm"
            >
              <option value="">{t('alerts.allBehaviors')}</option>
              {BEHAVIOR_TYPES.map((type) => (
                <option key={type} value={type}>
                  {BEHAVIOR_INFO[type].label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button type="submit" className="cs-btn-primary flex-1 px-4 py-2.5 text-sm">
              {t('alerts.applyFilters')}
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="cs-btn-secondary px-3.5 py-2.5 text-sm"
            >
              {t('alerts.resetFilters')}
            </button>
          </div>
        </form>
      </div>

      {error && <InlineNotice tone="error">{error}</InlineNotice>}
      {pageFeedback && (
        <InlineNotice
          tone="success"
          action={
            <button
              type="button"
              onClick={() => setPageFeedback('')}
              className="text-xs font-semibold text-forest underline underline-offset-2"
            >
              Dismiss
            </button>
          }
        >
          {pageFeedback}
        </InlineNotice>
      )}

      {loading ? (
        <LoadingCard message="Loading behavioral warning indicators..." />
      ) : alerts.length === 0 ? (
        <EmptyState
          title={t('alerts.emptyTitle')}
          body={t('alerts.emptyBody')}
          action={
            (checkStatusFilter || behaviorFilter || cameraFilter || dateFilter) && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="cs-btn-secondary px-4 py-2 text-sm"
              >
                Reset all filters
              </button>
            )
          }
        />
      ) : (
        <>
          {/* Mobile Stacked Cards (< md) */}
          <ul className="space-y-3 md:hidden" aria-label="Behavioral alert cards">
            {alerts.map((alert) => {
              const loc = formatLastKnownLocation(alert);
              const info = BEHAVIOR_INFO[alert.behaviorType] || BEHAVIOR_INFO.unclassified;
              return (
                <li key={alert.id} className="cs-card space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <BehaviorBadge type={alert.behaviorType} showPossible />
                    <CheckStatusBadge status={alert.checkStatus || 'new'} short />
                  </div>

                  {alert.snapshotData && (
                    <button
                      type="button"
                      onClick={() => openAlertModal(alert)}
                      aria-label={`Open snapshot and check details for Track #${alert.trackId}`}
                      className="block w-full text-left"
                    >
                      <AlertSnapshotView alert={alert} compact />
                    </button>
                  )}

                  <p className={`text-sm font-semibold ${info.textClass}`}>
                    {POSSIBLE_ANOMALY_TEXT}
                  </p>

                  {(alert.checkedByUsername || alert.checkNote) && (
                    <div className="rounded-[10px] border border-rule bg-cream px-3 py-2 text-xs text-charcoal">
                      {alert.checkedByUsername && (
                        <p className="font-semibold text-forest">
                          Updated by {alert.checkedByUsername}
                          {alert.checkedAtManila ? ` · ${alert.checkedAtManila}` : ''}
                        </p>
                      )}
                      {alert.checkNote && <p className="mt-0.5 text-muted">{alert.checkNote}</p>}
                    </div>
                  )}

                  <dl className="space-y-1.5 rounded-[10px] border border-rule bg-ivory p-3 text-xs">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted">Camera</dt>
                      <dd className="font-semibold text-charcoal">{alert.cameraName}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted">{t('alerts.lastKnownLocation')}</dt>
                      <dd className="text-right font-medium text-charcoal">
                        <span>{loc.place}</span>
                        {loc.coords && (
                          <span className="ml-1 font-mono text-muted">{loc.coords}</span>
                        )}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted">Detected (PHT)</dt>
                      <dd className="font-mono text-charcoal">
                        {formatManilaDateTime(alert.detectedAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted">Track / Birds in view</dt>
                      <dd className="font-mono text-charcoal">
                        #{alert.trackId} · {alert.chickenCount}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openAlertModal(alert)}
                      className="cs-btn-primary flex-1 px-3 py-2 text-sm"
                    >
                      {t('alerts.inspectTrail')}
                    </button>
                    {alert.cameraId && (
                      <Link
                        to={`/dashboard?camera=${encodeURIComponent(alert.cameraId)}`}
                        className="cs-btn-secondary cs-touch px-3 py-2 text-sm"
                      >
                        <span>Live</span>
                        <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Desktop Table (md+) */}
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={captionId}
            className="cs-card cs-table-wrapper hidden md:block"
          >
            <table
              className="cs-table text-left text-sm"
              style={{
                '--label-2': '"Behavior Type"',
                '--label-3': '"Camera & Location"',
                '--label-4': '"Team Status"',
                '--label-5': '"Detected (PHT)"',
                '--label-6': '"Details"'
              }}
            >
              <caption
                id={captionId}
                className="border-b border-rule px-4 py-3 text-left text-xs font-semibold text-muted"
              >
                Page <span className="font-mono text-charcoal">{page}</span> of{' '}
                <span className="font-mono text-charcoal">{totalPages}</span> ·{' '}
                <span className="font-mono text-charcoal">{total}</span> warning indicator(s) ·{' '}
                {POSSIBLE_ANOMALY_TEXT}
              </caption>
              <thead className="bg-ivory text-xs font-bold text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3">Snapshot</th>
                  <th scope="col" className="px-4 py-3">Behavior Type</th>
                  <th scope="col" className="px-4 py-3">Camera &amp; Location</th>
                  <th scope="col" className="px-4 py-3">Team Status</th>
                  <th scope="col" className="px-4 py-3">Detected (Asia/Manila)</th>
                  <th scope="col" className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {alerts.map((alert) => {
                  const loc = formatLastKnownLocation(alert);
                  const info = BEHAVIOR_INFO[alert.behaviorType] || BEHAVIOR_INFO.unclassified;
                  return (
                    <tr key={alert.id} className="hover:bg-ivory/60">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => openAlertModal(alert)}
                          aria-label={`View snapshot for Track #${alert.trackId} on ${alert.cameraName}`}
                          className="group relative block w-24 overflow-hidden rounded-[8px] border border-rule bg-ivory text-left"
                        >
                          {alert.snapshotData ? (
                            <div className="relative aspect-[16/10] w-full overflow-hidden bg-charcoal">
                              <img
                                src={alert.snapshotData}
                                alt={`Snapshot preview for Track #${alert.trackId}`}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                              <span
                                className={`absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-[3px] border border-card ${info.dotClass}`}
                                aria-hidden="true"
                              />
                            </div>
                          ) : (
                            <div className="flex aspect-[16/10] w-full items-center justify-center px-1 text-center font-mono text-[10px] text-muted">
                              No photo
                            </div>
                          )}
                        </button>
                      </td>
                      <th scope="row" className="px-4 py-3.5 font-semibold text-charcoal">
                        <div className="space-y-1">
                          <BehaviorBadge type={alert.behaviorType} showPossible />
                          <span className={`block text-xs font-medium ${info.textClass}`}>
                            {POSSIBLE_ANOMALY_TEXT}
                          </span>
                        </div>
                      </th>
                      <td className="px-4 py-3.5 text-charcoal">
                        <span className="font-semibold">{alert.cameraName}</span>
                        <span className="block text-xs text-muted">{loc.place}</span>
                        <span className="block font-mono text-xs text-muted">
                          Track #{alert.trackId} · {alert.chickenCount} birds
                          {loc.coords ? ` · xy ${loc.coords}` : ''}
                        </span>
                      </td>
                      <td className="max-w-[15rem] px-4 py-3.5 text-xs">
                        <div className="space-y-1">
                          <CheckStatusBadge status={alert.checkStatus || 'new'} short />
                          {alert.checkedByUsername && (
                            <span className="block font-medium text-charcoal">
                              by {alert.checkedByUsername}
                            </span>
                          )}
                          {alert.checkNote && (
                            <span className="block truncate text-muted" title={alert.checkNote}>
                              {alert.checkNote}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-charcoal">
                        {formatManilaDateTime(alert.detectedAt)}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openAlertModal(alert)}
                            className="cs-btn-secondary px-3 py-1.5 text-xs"
                          >
                            {t('alerts.inspectTrail')}
                          </button>
                          {alert.cameraId && (
                            <Link
                              to={`/dashboard?camera=${encodeURIComponent(alert.cameraId)}`}
                              aria-label={`Open live feed for ${alert.cameraName}`}
                              className="cs-btn-secondary cs-touch px-2.5 py-1.5 text-xs"
                            >
                              <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="font-mono font-semibold text-charcoal">
              Page {page} / {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="cs-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
              >
                {t('alerts.prevPage')}
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="cs-btn-secondary px-3.5 py-2 text-xs disabled:opacity-50"
              >
                {t('alerts.nextPage')}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Alert Snapshot, Pen Trail & Team Check Modal */}
      <ModalDialog
        open={Boolean(selectedAlert)}
        onClose={closeAlertModal}
        title="Flagged Alert & Pen Location"
        subtitle={selectedInfo ? selectedInfo.possibleLabel : undefined}
        maxWidth="56rem"
      >
        {selectedAlert && (
          <div className="space-y-4 text-sm">
            <div className="rounded-[12px] border border-warningBorder bg-warningTint p-3.5 text-xs leading-relaxed text-charcoal">
              <strong className="text-warningText">{POSSIBLE_ANOMALY_TEXT}:</strong>{' '}
              {selectedAlert.ruleSummary || selectedInfo?.plainSummary || selectedAlert.inspectionGuidance}
            </div>

            {/* Captured Snapshot + 60s Pen Floor Trail */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <AlertSnapshotView alert={selectedAlert} />
              <FlaggedPenMapSvg
                trail={selectedAlert.trail}
                lastKnownX={selectedAlert.lastKnownX}
                lastKnownY={selectedAlert.lastKnownY}
                behaviorType={selectedAlert.behaviorType}
                cameraName={selectedAlert.cameraName || 'Pen Camera'}
                trackId={selectedAlert.trackId}
              />
            </div>

            {/* Alert Metadata Strip */}
            <dl className="grid grid-cols-1 gap-3 rounded-[12px] border border-rule bg-ivory p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="font-mono uppercase text-muted">Camera &amp; Location</dt>
                <dd className="mt-0.5 font-semibold text-charcoal">
                  {selectedAlert.cameraName} ({selectedAlert.locationLabel})
                </dd>
              </div>
              <div>
                <dt className="font-mono uppercase text-muted">{t('alerts.lastKnownLocation')}</dt>
                <dd className="mt-0.5 font-mono text-charcoal">
                  ({selectedAlert.lastKnownX ?? '-'}, {selectedAlert.lastKnownY ?? '-'})
                </dd>
              </div>
              <div>
                <dt className="font-mono uppercase text-muted">Detected (Asia/Manila)</dt>
                <dd className="mt-0.5 font-mono text-charcoal">
                  {formatManilaDateTime(selectedAlert.detectedAt)}
                </dd>
              </div>
              <div>
                <dt className="font-mono uppercase text-muted">Track / Birds in View</dt>
                <dd className="mt-0.5 font-mono text-charcoal">
                  #{selectedAlert.trackId} · {selectedAlert.chickenCount} birds
                </dd>
              </div>
            </dl>

            {/* Shared Farm Staff Check & Shift Handoff Form */}
            <form
              method="post"
              action={`/api/alerts/${encodeURIComponent(selectedAlert.id)}/check`}
              aria-labelledby={checkFormHeadingId}
              onSubmit={handleSaveCheck}
              className="space-y-4 rounded-[14px] border border-rule bg-cream p-4"
            >
              <fieldset className="space-y-2.5">
                <legend
                  id={checkFormHeadingId}
                  className="text-sm font-bold text-charcoal"
                >
                  Team check status &amp; shift handoff
                </legend>
                <p className="text-xs text-muted">
                  Update this alert so teammates on shift know if someone is already checking or has inspected the pen.
                </p>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {CHECK_STATUS_TYPES.map((statusKey) => {
                    const spec = CHECK_STATUS_INFO[statusKey];
                    const selected = draftStatus === statusKey;
                    const radioId = `${checkFormHeadingId}-${statusKey}`;
                    return (
                      <label
                        key={statusKey}
                        htmlFor={radioId}
                        className={`flex min-h-[48px] cursor-pointer items-start gap-2.5 rounded-[12px] border p-3 ${
                          selected
                            ? 'border-forest bg-card shadow-card'
                            : 'border-rule bg-ivory hover:bg-card'
                        }`}
                      >
                        <input
                          id={radioId}
                          type="radio"
                          name="checkStatus"
                          value={statusKey}
                          checked={selected}
                          onChange={() => setDraftStatus(statusKey)}
                          className="sr-only"
                        />
                        <span
                          className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${spec.dotClass}`}
                          aria-hidden="true"
                        />
                        <span className="space-y-0.5">
                          <span className="block text-xs font-bold text-charcoal">
                            {spec.label}
                          </span>
                          <span className="block text-[11px] leading-snug text-muted">
                            {spec.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="flex flex-col gap-1.5">
                <label htmlFor={checkNoteId} className="text-xs font-semibold text-charcoal">
                  Shift handoff note (optional)
                </label>
                <textarea
                  id={checkNoteId}
                  name="note"
                  rows={2}
                  maxLength={500}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder="e.g. Checked drinker line, bird is walking normally"
                  className="cs-input min-h-[68px] w-full resize-y text-sm"
                />
              </div>

              {selectedAlert.checkedByUsername && (
                <p className="font-mono text-[11px] text-muted">
                  Last updated by{' '}
                  <strong className="text-charcoal">{selectedAlert.checkedByUsername}</strong>
                  {selectedAlert.checkedAtManila ? ` · ${selectedAlert.checkedAtManila}` : ''}
                </p>
              )}

              {checkFeedback && (
                <InlineNotice tone={checkFeedback.tone}>{checkFeedback.message}</InlineNotice>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {selectedAlert.cameraId ? (
                  <Link
                    to={`/dashboard?camera=${encodeURIComponent(selectedAlert.cameraId)}`}
                    onClick={closeAlertModal}
                    className="cs-btn-secondary cs-touch px-3.5 py-2 text-xs"
                  >
                    <span>Open live camera feed</span>
                    <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
                  </Link>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeAlertModal}
                    className="cs-btn-secondary px-4 py-2 text-sm"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={savingCheck}
                    className="cs-btn-primary px-5 py-2 text-sm disabled:opacity-60"
                  >
                    {savingCheck ? 'Saving...' : 'Save status'}
                  </button>
                </div>
              </div>
            </form>

            {relatedTrackAlerts.length > 0 && (
              <div className="rounded-[12px] border border-rule bg-cream p-3.5 text-xs space-y-2">
                <p className="font-mono font-semibold uppercase tracking-wider text-forest">
                  Earlier alerts for Track #{selectedAlert.trackId} on this camera
                </p>
                <ul className="divide-y divide-rule">
                  {relatedTrackAlerts.slice(0, 4).map((prev) => (
                    <li key={prev.id} className="flex items-center justify-between gap-2 py-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <BehaviorBadge type={prev.behaviorType} showPossible />
                        <CheckStatusBadge status={prev.checkStatus || 'new'} short />
                      </div>
                      <span className="font-mono text-muted">
                        {formatManilaDateTime(prev.detectedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}

export default AlertsPage;
