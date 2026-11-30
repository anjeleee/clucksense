import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { PageHeader, InlineNotice, LoadingCard } from '../components/ui.jsx';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import { BEHAVIOR_INFO } from '../constants/domain.js';
import { tokens } from '../theme/tokens.js';
import {
  buildHistorySummaryLine,
  buildAlertsCsv,
  getTodayManilaYmd,
  resolvePeriodLabel
} from '../utils/historySummary.js';
import { t } from '../i18n/index.js';

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const value = payload[0]?.value ?? 0;
  return (
    <div className="rounded-[10px] border border-rule bg-card px-3 py-2 text-xs shadow-floating">
      <p className="font-semibold text-charcoal">{label}</p>
      <p className="mt-0.5 font-mono font-semibold text-forest">
        {value} {value === 1 ? 'alert' : 'alerts'}
      </p>
    </div>
  );
}

export function MonitoringHistoryPage() {
  const { user, farms, activeFarmId, isSuperAdmin } = useAuth();
  const canViewCameraStats = user?.role === 'manager' || user?.role === 'super_admin';

  usePageMetadata({
    title: 'Monitoring History | CluckSense'
  });

  const [farmFilter, setFarmFilter] = useState(() =>
    isSuperAdmin ? activeFarmId || '' : activeFarmId || ''
  );
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [cameraFilter, setCameraFilter] = useState('');

  const [appliedFilters, setAppliedFilters] = useState({
    farmId: isSuperAdmin ? activeFarmId || '' : activeFarmId || '',
    startDate: '',
    endDate: '',
    cameraId: ''
  });

  const [cameras, setCameras] = useState([]);
  const [byTypeData, setByTypeData] = useState({
    totalAlerts: 0,
    byType: [],
    topCamera: null
  });
  const [overTimeData, setOverTimeData] = useState({
    perDay: [],
    perHourOfDay: []
  });
  const [byCameraData, setByCameraData] = useState({
    byCamera: [],
    smsSummary: { sent: 0, failed: 0, skipped: 0 }
  });

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const effectiveCameraDropdownFarm = isSuperAdmin ? farmFilter : activeFarmId;
  useEffect(() => {
    if (!user) return;
    if (!isSuperAdmin && !effectiveCameraDropdownFarm) return;
    const queryStr = effectiveCameraDropdownFarm
      ? `?farmId=${encodeURIComponent(effectiveCameraDropdownFarm)}`
      : '';
    apiRequest(`/api/cameras${queryStr}`)
      .then((res) => setCameras(res.cameras || []))
      .catch(() => setCameras([]));
  }, [effectiveCameraDropdownFarm, isSuperAdmin, user]);

  const buildQueryParams = useCallback((filters) => {
    const params = new URLSearchParams();
    if (filters.farmId) params.set('farmId', filters.farmId);
    if (filters.startDate) params.set('startDate', filters.startDate);
    if (filters.endDate) params.set('endDate', filters.endDate);
    if (filters.cameraId) params.set('cameraId', filters.cameraId);
    return params.toString();
  }, []);

  const loadStats = useCallback(async () => {
    if (!user) {
      return;
    }

    const effectiveFarmId = isSuperAdmin ? appliedFilters.farmId : activeFarmId || '';

    if (!isSuperAdmin && !effectiveFarmId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const qs = buildQueryParams({
        ...appliedFilters,
        farmId: effectiveFarmId
      });
      const suffix = qs ? `?${qs}` : '';

      const requests = [
        apiRequest(`/api/stats/alerts-by-type${suffix}`),
        apiRequest(`/api/stats/alerts-over-time${suffix}`)
      ];
      if (canViewCameraStats) {
        requests.push(apiRequest(`/api/stats/alerts-by-camera${suffix}`));
      }

      const [typeRes, timeRes, camRes] = await Promise.all(requests);

      setByTypeData({
        totalAlerts: typeRes.totalAlerts ?? 0,
        byType: typeRes.byType || [],
        topCamera: typeRes.topCamera || null
      });

      setOverTimeData({
        perDay: timeRes.perDay || [],
        perHourOfDay: timeRes.perHourOfDay || []
      });

      if (canViewCameraStats && camRes) {
        setByCameraData({
          byCamera: camRes.byCamera || [],
          smsSummary: camRes.smsSummary || { sent: 0, failed: 0, skipped: 0 }
        });
      }
    } catch (err) {
      setError(err.message || 'Unable to load monitoring history statistics.');
    } finally {
      setLoading(false);
    }
  }, [activeFarmId, appliedFilters, buildQueryParams, canViewCameraStats, isSuperAdmin, user]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  function handleApplyFilters(e) {
    e.preventDefault();
    setAppliedFilters({
      farmId: isSuperAdmin ? farmFilter : activeFarmId || '',
      startDate,
      endDate,
      cameraId: cameraFilter
    });
  }

  function handleResetFilters() {
    const defaultFarm = isSuperAdmin ? activeFarmId || '' : activeFarmId || '';
    setFarmFilter(defaultFarm);
    setStartDate('');
    setEndDate('');
    setCameraFilter('');
    setAppliedFilters({
      farmId: defaultFarm,
      startDate: '',
      endDate: '',
      cameraId: ''
    });
  }

  async function handleExportCsv() {
    setExporting(true);
    setError('');
    try {
      const exportFarmId = isSuperAdmin ? appliedFilters.farmId : activeFarmId || '';
      const params = new URLSearchParams();
      if (exportFarmId) params.set('farmId', exportFarmId);
      if (appliedFilters.startDate) params.set('startDate', appliedFilters.startDate);
      if (appliedFilters.endDate) params.set('endDate', appliedFilters.endDate);
      if (appliedFilters.cameraId) params.set('cameraId', appliedFilters.cameraId);
      params.set('page', '1');
      params.set('limit', '100');

      const firstPage = await apiRequest(`/api/alerts?${params.toString()}`);
      const allRows = [...(firstPage.alerts || [])];
      const maxPages = Math.min(firstPage.totalPages || 1, 10);

      for (let p = 2; p <= maxPages; p += 1) {
        params.set('page', String(p));
        const nextRes = await apiRequest(`/api/alerts?${params.toString()}`);
        allRows.push(...(nextRes.alerts || []));
      }

      const csvContent = buildAlertsCsv(allRows);
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = getTodayManilaYmd();
      link.href = url;
      link.download = `clucksense-monitoring-history-${stamp}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'Unable to export CSV file.');
    } finally {
      setExporting(false);
    }
  }

  const summaryLine = useMemo(() => {
    const periodLabel = resolvePeriodLabel({
      startDate: appliedFilters.startDate,
      endDate: appliedFilters.endDate
    });
    return buildHistorySummaryLine({
      periodLabel,
      totalAlerts: byTypeData.totalAlerts,
      byType: byTypeData.byType,
      topCamera: byTypeData.topCamera
    });
  }, [appliedFilters.endDate, appliedFilters.startDate, byTypeData]);

  const monoFontStack = tokens.fonts.mono.join(', ');

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="03 // MONITORING RECORDS"
        title={t('history.title')}
        subtitle={t('history.subtitle')}
        actions={
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="cs-btn-secondary px-4 py-2.5 text-sm disabled:opacity-60"
          >
            {exporting ? t('history.exportingCsv') : t('history.exportCsv')}
          </button>
        }
      />

      {/* Top One-Line Fixed-Template Database Summary */}
      <div
        role="note"
        aria-label="Monitoring history summary"
        className="rounded-[12px] border border-rule bg-powder px-4 py-3 text-sm text-charcoal shadow-card"
      >
        <p className="font-medium leading-snug">{summaryLine}</p>
      </div>

      {/* Filters: Farm (super_admin only), Date Range, Camera */}
      <div role="search" className="cs-card p-4">
        <form
          method="get"
          action="/api/stats/alerts-by-type"
          onSubmit={handleApplyFilters}
          className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
            isSuperAdmin ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
          }`}
        >
          {isSuperAdmin && (
            <div className="flex min-w-0 flex-col gap-1.5">
              <label htmlFor="hist-farm" className="text-xs font-semibold text-muted">
                {t('history.farmFilterLabel')}
              </label>
              <select
                id="hist-farm"
                name="farmId"
                value={farmFilter}
                onChange={(e) => {
                  setFarmFilter(e.target.value);
                  setCameraFilter('');
                }}
                className="cs-input text-sm"
              >
                <option value="">{t('history.allFarms')}</option>
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="hist-from" className="text-xs font-semibold text-muted">
              {t('history.fromDateLabel')}
            </label>
            <input
              id="hist-from"
              name="startDate"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="cs-input font-mono text-sm"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="hist-to" className="text-xs font-semibold text-muted">
              {t('history.toDateLabel')}
            </label>
            <input
              id="hist-to"
              name="endDate"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="cs-input font-mono text-sm"
            />
          </div>

          <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor="hist-camera" className="text-xs font-semibold text-muted">
              {t('history.cameraFilterLabel')}
            </label>
            <select
              id="hist-camera"
              name="cameraId"
              value={cameraFilter}
              onChange={(e) => setCameraFilter(e.target.value)}
              className="cs-input text-sm"
            >
              <option value="">{t('history.allCameras')}</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button type="submit" className="cs-btn-primary flex-1 px-4 py-2.5 text-sm">
              {t('history.applyFilters')}
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="cs-btn-secondary px-3.5 py-2.5 text-sm"
            >
              {t('history.resetFilters')}
            </button>
          </div>
        </form>
      </div>

      {error && <InlineNotice tone="error">{error}</InlineNotice>}

      {loading ? (
        <LoadingCard message="Loading monitoring history charts..." />
      ) : (
        <div className="space-y-5">
          {/* (1) Bar Chart of Alerts by Behavior Type */}
          <figure className="cs-card space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-charcoal">{t('history.byTypeTitle')}</h2>
              <span className="font-mono text-xs text-muted">
                Total: {byTypeData.totalAlerts}
              </span>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={byTypeData.byType}
                  margin={{ top: 8, right: 8, left: -16, bottom: 8 }}
                >
                  <CartesianGrid stroke={tokens.colors.rule} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tokens.colors.charcoal, fontSize: 12 }}
                    axisLine={{ stroke: tokens.colors.subtle }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{
                      fill: tokens.colors.muted,
                      fontSize: 12,
                      fontFamily: monoFontStack
                    }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={<ChartTooltip />}
                    cursor={{ fill: tokens.colors.hoverWash }}
                  />
                  <Bar
                    dataKey="count"
                    name="Alerts"
                    radius={[6, 6, 0, 0]}
                    isAnimationActive={false}
                  >
                    {byTypeData.byType.map((entry) => {
                      const info = BEHAVIOR_INFO[entry.behaviorType] || BEHAVIOR_INFO.unclassified;
                      return <Cell key={entry.behaviorType} fill={info.boxStroke} />;
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <figcaption className="border-t border-rule pt-2.5 text-xs text-muted">
              {t('history.byTypeCaption')}
            </figcaption>
            <table className="visually-hidden">
              <caption>{t('history.byTypeTitle')}</caption>
              <thead>
                <tr>
                  <th scope="col">Behavior Type</th>
                  <th scope="col">Alert Count</th>
                </tr>
              </thead>
              <tbody>
                {byTypeData.byType.map((row) => (
                  <tr key={row.behaviorType}>
                    <th scope="row">{row.label}</th>
                    <td>{row.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </figure>

          {/* (2) Bar Charts of Alerts per Day and per Hour of Day (Asia/Manila) */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <figure className="cs-card space-y-3 p-5">
              <h2 className="text-base font-bold text-charcoal">{t('history.perDayTitle')}</h2>
              {overTimeData.perDay.length === 0 ? (
                <p className="py-16 text-center text-sm text-muted">
                  No alerts recorded for the selected dates.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={overTimeData.perDay}
                      margin={{ top: 8, right: 8, left: -16, bottom: 8 }}
                    >
                      <CartesianGrid stroke={tokens.colors.rule} vertical={false} />
                      <XAxis
                        dataKey="date"
                        tick={{
                          fill: tokens.colors.charcoal,
                          fontSize: 11,
                          fontFamily: monoFontStack
                        }}
                        axisLine={{ stroke: tokens.colors.subtle }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{
                          fill: tokens.colors.muted,
                          fontSize: 12,
                          fontFamily: monoFontStack
                        }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        content={<ChartTooltip />}
                        cursor={{ fill: tokens.colors.hoverWash }}
                      />
                      <Bar
                        dataKey="count"
                        name="Alerts"
                        fill={tokens.colors.forest}
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
              <figcaption className="border-t border-rule pt-2.5 text-xs text-muted">
                {t('history.perDayCaption')}
              </figcaption>
            </figure>

            <figure className="cs-card space-y-3 p-5">
              <h2 className="text-base font-bold text-charcoal">{t('history.perHourTitle')}</h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overTimeData.perHourOfDay}
                    margin={{ top: 8, right: 8, left: -16, bottom: 8 }}
                  >
                    <CartesianGrid stroke={tokens.colors.rule} vertical={false} />
                    <XAxis
                      dataKey="label"
                      interval={3}
                      tick={{
                        fill: tokens.colors.charcoal,
                        fontSize: 11,
                        fontFamily: monoFontStack
                      }}
                      axisLine={{ stroke: tokens.colors.subtle }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{
                        fill: tokens.colors.muted,
                        fontSize: 12,
                        fontFamily: monoFontStack
                      }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      content={<ChartTooltip />}
                      cursor={{ fill: tokens.colors.hoverWash }}
                    />
                    <Bar
                      dataKey="count"
                      name="Alerts"
                      fill={tokens.colors.deepGreen}
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <figcaption className="border-t border-rule pt-2.5 text-xs text-muted">
                {t('history.perHourCaption')}
              </figcaption>
            </figure>
          </div>

          {/* (3) Bar Chart of Alerts by Camera (Managers & Super Admin ONLY) + SMS Counts */}
          {canViewCameraStats && (
            <figure className="cs-card space-y-4 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="text-base font-bold text-charcoal">{t('history.byCameraTitle')}</h2>

                {/* Aggregate SMS counts (sent, failed, skipped) */}
                <div
                  aria-label="SMS delivery summary counts"
                  className="flex flex-wrap items-center gap-2 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-sage px-3 py-1 font-semibold text-charcoal">
                    <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
                    <span>{t('history.smsSent')}:</span>
                    <span className="font-mono">{byCameraData.smsSummary.sent}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-warningBorder bg-warningTint px-3 py-1 font-semibold text-charcoal">
                    <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
                    <span>{t('history.smsFailed')}:</span>
                    <span className="font-mono">{byCameraData.smsSummary.failed}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-ivory px-3 py-1 font-semibold text-charcoal">
                    <span className="h-2 w-2 rounded-full bg-subtle" aria-hidden="true" />
                    <span>{t('history.smsSkipped')}:</span>
                    <span className="font-mono">{byCameraData.smsSummary.skipped}</span>
                  </span>
                </div>
              </div>

              {byCameraData.byCamera.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted">
                  No cameras match the current filter.
                </p>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={byCameraData.byCamera}
                      margin={{ top: 8, right: 8, left: -16, bottom: 8 }}
                    >
                      <CartesianGrid stroke={tokens.colors.rule} vertical={false} />
                      <XAxis
                        dataKey="cameraName"
                        tick={{ fill: tokens.colors.charcoal, fontSize: 11 }}
                        axisLine={{ stroke: tokens.colors.subtle }}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{
                          fill: tokens.colors.muted,
                          fontSize: 12,
                          fontFamily: monoFontStack
                        }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        content={<ChartTooltip />}
                        cursor={{ fill: tokens.colors.hoverWash }}
                      />
                      <Bar
                        dataKey="count"
                        name="Alerts"
                        fill={tokens.colors.forest}
                        radius={[6, 6, 0, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}

              <figcaption className="border-t border-rule pt-2.5 text-xs text-muted">
                {t('history.byCameraCaption')}
              </figcaption>
            </figure>
          )}
        </div>
      )}
    </div>
  );
}

export default MonitoringHistoryPage;
