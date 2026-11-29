import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { BrandMark } from './BrandMark.jsx';
import { BehaviorBadge } from './BehaviorBadge.jsx';
import { POSSIBLE_ANOMALY_TEXT } from '../constants/domain.js';
import { tokens } from '../theme/tokens.js';
import {
  PREVIEW_WINDOW_META,
  SAMPLE_LIVE_FRAME,
  SAMPLE_ALERTS,
  SAMPLE_SMS,
  FLOATING_SAMPLE_ALERT
} from '../data/landingSampleData.ts';

/**
 * Reusable subtle macOS window chrome titlebar (decorative window dots + centered
 * address/context pill + right status slot). Strictly decorative, never encodes alert data.
 */
export function MacWindowChrome({ addressLabel = PREVIEW_WINDOW_META.addressLabel, rightSlot }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 border-b border-rule bg-cream px-3 py-2.5 sm:grid sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-3 sm:px-5 sm:py-3">
      <span className="inline-flex shrink-0 items-center gap-1.5" aria-hidden="true">
        <span className="h-2.5 w-2.5 rounded-full bg-macClose sm:h-3 sm:w-3" />
        <span className="h-2.5 w-2.5 rounded-full bg-macMinimize sm:h-3 sm:w-3" />
        <span className="h-2.5 w-2.5 rounded-full bg-macMaximize sm:h-3 sm:w-3" />
      </span>

      <div className="mx-auto hidden min-w-0 w-full max-w-xs items-center justify-center overflow-hidden rounded-full border border-rule bg-card px-3.5 py-1 font-mono text-[11px] font-medium text-muted shadow-card sm:flex">
        <span className="truncate">{addressLabel}</span>
      </div>

      <div className="flex shrink-0 items-center justify-end">{rightSlot}</div>
    </div>
  );
}

/**
 * Fixed semantic live-status pill pairing calm pulsing dot + high-contrast text label
 * so stream health is readable at a glance without noisy icons.
 */
export function StreamStatusPill({ state = 'live', liveLabel = 'Stream: Live' }) {
  if (state === 'retrying') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-warningBorder bg-warningTint px-3 py-1 text-xs font-semibold text-charcoal">
        <span className="h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
        <span>Stream unavailable, retrying</span>
      </span>
    );
  }

  if (state === 'loading') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-powder px-3 py-1 text-xs font-semibold text-charcoal">
        <span className="h-2 w-2 shrink-0 rounded-full bg-muted" aria-hidden="true" />
        <span>Loading stream...</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-sage px-3 py-1 text-xs font-semibold text-charcoal">
      <span
        className="cs-live-pulse h-2 w-2 shrink-0 rounded-full bg-forest"
        aria-hidden="true"
      />
      <span>{liveLabel}</span>
    </span>
  );
}

/**
 * Interactive clickable alert row inside the sample "02 Alerts" tab so visitors
 * can click any sample alert to inspect plain-English guidance.
 */
export function AlertPreviewRow({
  timeLabel,
  cameraName,
  locationLabel,
  behaviorType,
  trackId,
  needsInspection = false,
  selected = false,
  onSelect
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`flex w-full flex-col gap-2 px-4 py-3.5 text-left sm:flex-row sm:items-center sm:justify-between ${
        selected
          ? 'bg-warningTint'
          : needsInspection
            ? 'bg-warningTint/55 hover:bg-warningTint'
            : 'bg-card hover:bg-ivory'
      }`}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <BehaviorBadge type={behaviorType} showPossible />
          {trackId !== undefined && (
            <span className="font-mono text-xs font-semibold text-muted">Track #{trackId}</span>
          )}
        </div>
        <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-charcoal">
          <span>{cameraName}</span>
          {locationLabel && <span className="font-normal text-muted">· {locationLabel}</span>}
        </p>
        <p className="text-xs font-medium text-warningText">{POSSIBLE_ANOMALY_TEXT}</p>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 sm:flex-col sm:items-end">
        <span className="font-mono text-xs font-medium text-muted">{timeLabel}</span>
        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold text-charcoal ${
            needsInspection ? 'border-warningBorder bg-card' : 'border-rule bg-sage'
          }`}
        >
          {needsInspection ? (
            <AlertTriangle className="h-3 w-3 text-warningText" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-3 w-3 text-forest" aria-hidden="true" />
          )}
          <span>{needsInspection ? 'Needs check' : 'Inspected'}</span>
        </span>
      </div>
    </button>
  );
}

/**
 * Interactive overhead broiler pen camera sample frame layered with calibrated green/orange
 * markers. Clicking either the flagged chicken (#14) or a normal flock bird (#04) updates
 * the farmer-friendly readout below. Strictly static sample data, never real live detections.
 */
export function SampleCameraFrameSvg({
  compact = false,
  selectedBirdId = 14,
  onSelectBird = null
}) {
  const flockBoxes = SAMPLE_LIVE_FRAME.boxes.filter((b) => !b.outlier);
  const outlier = SAMPLE_LIVE_FRAME.boxes.find((b) => b.outlier);
  const interactiveBirds = SAMPLE_LIVE_FRAME.boxes.filter((b) => b.interactive);

  return (
    <div className="relative overflow-hidden rounded-[14px] border border-rule bg-charcoal">
      <div className={`relative w-full ${compact ? 'aspect-[16/10]' : 'aspect-[16/9]'}`}>
        <img
          src={SAMPLE_LIVE_FRAME.imageUrl}
          alt="Sample overhead CCTV camera frame of a broiler chicken pen with normal flock birds near the feeder line and one isolated chicken on the right"
          width="1280"
          height="720"
          loading={compact ? 'lazy' : 'eager'}
          decoding="async"
          className="h-full w-full object-cover"
        />

        {/* Calibrated SVG Computer Vision Bounding-Box Overlay */}
        <svg
          viewBox="0 0 1000 562"
          preserveAspectRatio="xMidYMid slice"
          role="img"
          aria-label="Sample vision overlay showing 13 normal chickens tracked in green boxes and 1 isolated chicken highlighted in an orange warning box labeled Possible isolation"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {/* 13 Normal Flock Tracking Boxes (Forest Green) */}
          {flockBoxes.map((b) => {
            const isPicked = !compact && selectedBirdId === b.id;
            return (
              <rect
                key={b.id}
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                rx="8"
                fill={tokens.colors.boxGreenFill}
                stroke={isPicked ? tokens.colors.card : tokens.colors.forest}
                strokeWidth={isPicked ? '3.5' : '2.2'}
              />
            );
          })}

          {/* Isolated Outlier Bird #14 (Soft Orange Warning Box + Corner Reticles + Label Chip) */}
          {outlier && (
            <g>
              <polyline
                points="595,256 648,242 696,226 742,212"
                fill="none"
                stroke={tokens.colors.warning}
                strokeWidth="3"
                strokeDasharray="8 6"
                strokeLinecap="round"
              />

              <rect
                x={outlier.x}
                y={outlier.y}
                width={outlier.w}
                height={outlier.h}
                rx="10"
                fill={tokens.colors.boxOrangeFill}
                stroke={tokens.colors.warning}
                strokeWidth={selectedBirdId === outlier.id ? '4' : '3'}
              />

              <path
                d={`M${outlier.x} ${outlier.y + 18} V${outlier.y} H${outlier.x + 18} M${outlier.x + outlier.w - 18} ${outlier.y} H${outlier.x + outlier.w} V${outlier.y + 18} M${outlier.x} ${outlier.y + outlier.h - 18} V${outlier.y + outlier.h} H${outlier.x + 18} M${outlier.x + outlier.w - 18} ${outlier.y + outlier.h} H${outlier.x + outlier.w} V${outlier.y + outlier.h - 18}`}
                fill="none"
                stroke={tokens.colors.card}
                strokeWidth="2.5"
              />

              <rect
                x={outlier.x}
                y={outlier.y - 30}
                width="96"
                height="24"
                rx="6"
                fill={tokens.colors.warning}
              />
              <text
                x={outlier.x + 10}
                y={outlier.y - 14}
                fill={tokens.colors.charcoal}
                fontSize="13"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                TRACK #14
              </text>

              <rect
                x={outlier.x - 102}
                y={outlier.y + outlier.h + 14}
                width="224"
                height="42"
                rx="10"
                fill={tokens.colors.card}
                stroke={tokens.colors.warning}
                strokeWidth="2"
              />
              <polygon
                points={`${outlier.x - 80},${outlier.y + outlier.h + 26} ${outlier.x - 89},${outlier.y + outlier.h + 43} ${outlier.x - 71},${outlier.y + outlier.h + 43}`}
                fill={tokens.colors.warningText}
              />
              <text
                x={outlier.x - 62}
                y={outlier.y + outlier.h + 40}
                fill={tokens.colors.charcoal}
                fontSize="17"
                fontWeight="700"
                fontFamily="DM Sans, sans-serif"
              >
                {SAMPLE_LIVE_FRAME.outlierLabel}
              </text>
            </g>
          )}
        </svg>

        {/* Accessible Interactive Marker Hotspots on the Pen Frame (desktop & touch) */}
        {!compact && onSelectBird &&
          interactiveBirds.map((bird) => {
            const leftPct = ((bird.x + bird.w / 2) / 1000) * 100;
            const topPct = ((bird.y + bird.h / 2) / 562) * 100;
            const active = selectedBirdId === bird.id;
            return (
              <button
                key={bird.id}
                type="button"
                aria-pressed={active}
                aria-label={`Inspect sample bird #${bird.id}: ${bird.label}`}
                onClick={() => onSelectBird(bird.id)}
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-2"
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded-full border-2 border-card shadow-floating ${
                    bird.outlier
                      ? 'cs-marker-pulse bg-warning'
                      : active
                        ? 'bg-forest'
                        : 'bg-forest/85'
                  }`}
                />
              </button>
            );
          })}

        {/* Subtle Dark Camera Telemetry HUD */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-videoTagBg px-3 py-1 font-mono text-[11px] font-semibold text-card">
            <span className="cs-live-pulse h-2 w-2 rounded-full bg-macMaximize" aria-hidden="true" />
            <span>{SAMPLE_LIVE_FRAME.cameraCode} · GROWER HOUSE 1</span>
          </span>
          {!compact && (
            <span className="hidden rounded-full bg-videoTagBg px-3 py-1 font-mono text-[11px] font-medium text-card sm:inline-flex">
              13 NORMAL · 1 FLAGGED
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Clean open status footer bar rendered inside the preview window.
 */
export function PreviewStatusRow({
  streamState = 'live',
  chickensInView = SAMPLE_LIVE_FRAME.chickensInView,
  activeAlerts = SAMPLE_LIVE_FRAME.activeAlerts,
  padBottomForChip = false
}) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-t border-rule bg-cream px-3 py-2.5 sm:gap-3 sm:px-5 sm:py-3 ${
        padBottomForChip ? 'sm:pb-9' : ''
      }`}
    >
      <StreamStatusPill state={streamState} liveLabel="Stream: Live" />

      <div className="flex flex-wrap items-center gap-2 text-[11px] sm:gap-4 sm:text-xs">
        <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-charcoal">
          <span className="text-muted">Chickens in view</span>
          <span className="text-xs sm:text-sm">{chickensInView}</span>
        </span>
        <span className="hidden h-4 w-px bg-rule sm:inline-block" aria-hidden="true" />
        <span className="inline-flex items-center gap-1.5 rounded-full border border-warningBorder bg-warningTint px-2.5 py-0.5 font-mono font-semibold text-charcoal sm:px-3 sm:py-1">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warningText" aria-hidden="true" />
          <span>Active alerts {activeAlerts}</span>
        </span>
      </div>
    </div>
  );
}

const PREVIEW_TABS = [
  { id: 'live', label: '01 Live' },
  { id: 'alerts', label: '02 Alerts' },
  { id: 'sms', label: '03 SMS' }
];

/**
 * Interactive Hero Monitoring Preview built simply for farmers:
 * - Click chickens directly on the sample pen view (#14 Flagged or #04 Normal) to see plain-English inspection notes
 * - Switch between 01 Live, 02 Alerts (interactive rows), and 03 SMS via keyboard-accessible ARIA tabs.
 */
export function LandingPreviewWindow() {
  const [activeTab, setActiveTab] = useState('live');
  const [selectedBirdId, setSelectedBirdId] = useState(14);
  const [selectedAlertId, setSelectedAlertId] = useState(SAMPLE_ALERTS[0].id);
  const tabRefs = useRef([]);
  const panelRefs = useRef({});
  const uid = useId();

  useEffect(() => {
    const cleanups = [];
    for (const tab of PREVIEW_TABS) {
      const panelEl = panelRefs.current[tab.id];
      if (!panelEl) continue;
      const onBeforeMatch = () => setActiveTab(tab.id);
      panelEl.addEventListener('beforematch', onBeforeMatch);
      cleanups.push(() => panelEl.removeEventListener('beforematch', onBeforeMatch));
    }
    return () => cleanups.forEach((fn) => fn());
  }, []);

  function handleTabKeyDown(event, index) {
    let nextIndex = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % PREVIEW_TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + PREVIEW_TABS.length) % PREVIEW_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = PREVIEW_TABS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const nextTab = PREVIEW_TABS[nextIndex];
      setActiveTab(nextTab.id);
      const nextBtn = tabRefs.current[nextIndex];
      nextBtn?.focus();
      nextBtn?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  const selectedBird =
    SAMPLE_LIVE_FRAME.boxes.find((b) => b.id === selectedBirdId && b.interactive) ||
    SAMPLE_LIVE_FRAME.boxes.find((b) => b.outlier);
  const selectedAlert =
    SAMPLE_ALERTS.find((a) => a.id === selectedAlertId) || SAMPLE_ALERTS[0];

  return (
    <figure className="min-w-0">
      <div className="relative">
        <div className="cs-window-frame overflow-hidden">
          {/* macOS-style Editorial Window Header */}
          <MacWindowChrome
            addressLabel={PREVIEW_WINDOW_META.addressLabel}
            rightSlot={
              <span className="rounded-full border border-rule bg-card px-2.5 py-0.5 font-mono text-[11px] font-semibold text-muted">
                {PREVIEW_WINDOW_META.badge}
              </span>
            }
          />

          {/* Workspace Toolbar + Numbered ARIA Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule bg-card px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2.5">
              <BrandMark size="sm" priority decorative />
              <div>
                <span className="block text-sm font-bold leading-tight text-charcoal">
                  {PREVIEW_WINDOW_META.title}
                </span>
                <span className="block font-mono text-[11px] text-muted">
                  {SAMPLE_LIVE_FRAME.cameraName}
                </span>
              </div>
            </div>

            <div
              role="tablist"
              aria-label="Live monitoring sample views"
              className="flex flex-nowrap items-center gap-1.5 overflow-x-auto"
            >
              {PREVIEW_TABS.map((tab, idx) => {
                const selected = activeTab === tab.id;
                const tabId = `${uid}-tab-${tab.id}`;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    id={tabId}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setActiveTab(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, idx)}
                    className="cs-tab-pill flex-none px-3.5 py-2 font-mono text-xs font-semibold whitespace-nowrap"
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tab Panels: shared single grid cell so hidden="until-found" never adds phantom gap,
              while each tab sizes cleanly to its own natural height with zero excess white space */}
          <div className="grid bg-card">
            {/* 01 Live: Interactive Pen View */}
            <div
              ref={(el) => {
                panelRefs.current.live = el;
              }}
              role="tabpanel"
              aria-labelledby={`${uid}-tab-live`}
              tabIndex={activeTab === 'live' ? 0 : undefined}
              hidden={activeTab !== 'live' ? 'until-found' : undefined}
              className="cs-tab-panel col-start-1 row-start-1"
            >
              <div className="space-y-3.5 p-4 sm:p-5">
                <SampleCameraFrameSvg
                  selectedBirdId={selectedBirdId}
                  onSelectBird={setSelectedBirdId}
                />

                {/* Simple Interactive Bird Inspector Strip (click markers on photo OR tap buttons below) */}
                {selectedBird && (
                  <div
                    aria-live="polite"
                    className={`rounded-[12px] border px-3.5 py-3 text-xs ${
                      selectedBird.outlier
                        ? 'border-warningBorder bg-warningTint'
                        : 'border-rule bg-sageSoft'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedBird.outlier ? (
                          <AlertTriangle
                            className="h-4 w-4 shrink-0 text-warningText"
                            aria-hidden="true"
                          />
                        ) : (
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-forest"
                            aria-hidden="true"
                          />
                        )}
                        <span className="font-mono font-bold text-charcoal">
                          Track #{selectedBird.id}
                        </span>
                        <span
                          className={`font-semibold ${
                            selectedBird.outlier ? 'text-warningText' : 'text-forest'
                          }`}
                        >
                          {selectedBird.label}
                        </span>
                      </div>

                      {/* Quick 2-tap toggle for effortless mobile interaction */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-pressed={selectedBirdId === 14}
                          onClick={() => setSelectedBirdId(14)}
                          className={`min-h-[34px] min-w-[34px] rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                            selectedBirdId === 14
                              ? 'border-warningBorder bg-card text-warningText shadow-card'
                              : 'border-transparent text-muted hover:text-charcoal'
                          }`}
                        >
                          Flagged #14
                        </button>
                        <button
                          type="button"
                          aria-pressed={selectedBirdId === 4}
                          onClick={() => setSelectedBirdId(4)}
                          className={`min-h-[34px] min-w-[34px] rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                            selectedBirdId === 4
                              ? 'border-forest bg-card text-forest shadow-card'
                              : 'border-transparent text-muted hover:text-charcoal'
                          }`}
                        >
                          Normal #04
                        </button>
                      </div>
                    </div>

                    <p className="mt-1.5 leading-relaxed text-charcoal">
                      <span className="font-semibold">{selectedBird.zone}:</span>{' '}
                      {selectedBird.farmerSummary}
                    </p>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span className="font-medium text-muted">
                    Tap a chicken marker above to inspect sample details
                  </span>
                  <span className="font-mono text-[11px]">PHT (UTC+8)</span>
                </div>
              </div>
            </div>

            {/* 02 Alerts: Interactive Alert Inspector */}
            <div
              ref={(el) => {
                panelRefs.current.alerts = el;
              }}
              role="tabpanel"
              aria-labelledby={`${uid}-tab-alerts`}
              tabIndex={activeTab === 'alerts' ? 0 : undefined}
              hidden={activeTab !== 'alerts' ? 'until-found' : undefined}
              className="cs-tab-panel col-start-1 row-start-1"
            >
              <div>
                <div className="flex items-center justify-between border-b border-rule bg-cream px-4 py-2.5 text-xs sm:px-5">
                  <span className="font-mono font-semibold text-forest">
                    02 // TAP ANY SAMPLE ALERT TO INSPECT
                  </span>
                  <span className="font-mono text-muted">PHT (UTC+8)</span>
                </div>
                <div className="divide-y divide-rule border-b border-rule">
                  {SAMPLE_ALERTS.map((item) => (
                    <AlertPreviewRow
                      key={item.id}
                      timeLabel={item.timeLabel}
                      cameraName={item.cameraName}
                      locationLabel={item.locationLabel}
                      behaviorType={item.behaviorType}
                      trackId={item.trackId}
                      needsInspection={item.needsInspection}
                      selected={selectedAlertId === item.id}
                      onSelect={() => setSelectedAlertId(item.id)}
                    />
                  ))}
                </div>

                <div aria-live="polite" className="bg-ivory px-4 py-3.5 sm:px-5">
                  <div className="rounded-[12px] border border-rule bg-card px-4 py-3 shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[11px] font-semibold uppercase tracking-wide text-forest">
                        WHERE TO LOOK (TRACK #{selectedAlert.trackId})
                      </p>
                      <span className="font-mono text-[11px] font-medium text-muted">
                        {selectedAlert.cameraName} · {selectedAlert.timeLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-charcoal">
                      {selectedAlert.whereToLook}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* 03 SMS */}
            <div
              ref={(el) => {
                panelRefs.current.sms = el;
              }}
              role="tabpanel"
              aria-labelledby={`${uid}-tab-sms`}
              tabIndex={activeTab === 'sms' ? 0 : undefined}
              hidden={activeTab !== 'sms' ? 'until-found' : undefined}
              className="cs-tab-panel col-start-1 row-start-1"
            >
              <div className="space-y-4 p-5 sm:p-6">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-forest">
                    03 // ON-DUTY SMS PREVIEW
                  </span>
                  <span className="font-mono text-muted">{SAMPLE_SMS.timeLabel} PHT</span>
                </div>

                <div className="mx-auto w-full max-w-md space-y-3">
                  <div className="rounded-[18px] border border-rule bg-ivory p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between border-b border-rule pb-2.5">
                      <span className="text-xs font-bold text-charcoal">
                        {SAMPLE_SMS.senderLabel}
                      </span>
                      <span className="font-mono text-xs text-muted">{SAMPLE_SMS.timeLabel}</span>
                    </div>

                    <div className="rounded-[14px] border border-rule bg-card px-4 py-3 text-sm font-medium leading-relaxed text-charcoal shadow-card">
                      {SAMPLE_SMS.message}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] font-medium text-muted">
                      <span>Sent to on-duty opted-in staff</span>
                      <span className="font-mono">0917*****23</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="rounded-[12px] border border-rule bg-cream px-3.5 py-2.5">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-forest">
                        Delivery Rule
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-charcoal">
                        On-duty &amp; opted-in staff only
                      </p>
                    </div>
                    <div className="rounded-[12px] border border-rule bg-cream px-3.5 py-2.5">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-forest">
                        Number Privacy
                      </p>
                      <p className="mt-0.5 text-xs font-medium text-charcoal">
                        Encrypted at rest, always masked
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-center text-xs leading-relaxed text-muted">
                  {SAMPLE_SMS.caption}
                </p>
              </div>
            </div>
          </div>

          {/* Shared Window Status Footer Bar with bottom clearance for the anchored floating alert pill */}
          <PreviewStatusRow padBottomForChip />
        </div>

        {/* Layered Floating Sample Alert Chip anchored to the window corner without overlapping text */}
        <div className="mt-3 sm:absolute sm:-bottom-7 sm:-left-4 sm:mt-0 sm:max-w-xs">
          <div className="inline-flex max-w-full items-center gap-3 rounded-[14px] border border-warningBorder bg-card px-4 py-2.5 shadow-popover">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold text-charcoal">
                {FLOATING_SAMPLE_ALERT.title}
              </p>
              <p className="truncate text-xs text-muted">{FLOATING_SAMPLE_ALERT.detail}</p>
            </div>
          </div>
        </div>
      </div>

      <figcaption className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-muted sm:mt-11 sm:pl-1">
        <span>{PREVIEW_WINDOW_META.caption}</span>
        <span className="hidden font-mono text-[11px] sm:inline">House 1 · South Bay</span>
      </figcaption>
    </figure>
  );
}

/**
 * Compact macOS-framed static status illustration used on the Login page left brand panel.
 */
export function CompactStatusPreviewCard() {
  return (
    <figure className="cs-window-frame overflow-hidden">
      <MacWindowChrome
        addressLabel="clucksense.farm / live"
        rightSlot={
          <span className="rounded-full border border-rule bg-card px-2 py-0.5 font-mono text-[10px] font-semibold text-muted">
            {PREVIEW_WINDOW_META.badge}
          </span>
        }
      />

      <div className="space-y-3 bg-card p-3.5">
        <SampleCameraFrameSvg compact />
        <div className="flex items-center justify-between text-xs text-muted">
          <span className="inline-flex items-center gap-1.5 font-medium text-charcoal">
            <CheckCircle2 className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
            <span>Multi-farm scoped workspace</span>
          </span>
          <span className="font-mono">PHT</span>
        </div>
      </div>

      <PreviewStatusRow />

      <figcaption className="border-t border-rule bg-card px-4 py-2 text-xs text-muted">
        {PREVIEW_WINDOW_META.caption}
      </figcaption>
    </figure>
  );
}
