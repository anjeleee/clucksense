import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { BehaviorBadge } from './BehaviorBadge.jsx';
import {
  BEHAVIOR_INFO,
  BEHAVIOR_TYPES,
  CHECK_STATUS_INFO
} from '../constants/domain.js';
import { tokens } from '../theme/tokens.js';
import { formatManilaDateTime } from '../utils/manilaTime.js';

/**
 * Shared team check status pill (New / Checking pen / Checked) pairing a colored dot
 * with high-contrast text (never color alone).
 */
export function CheckStatusBadge({ status = 'new', short = false }) {
  const key = CHECK_STATUS_INFO[status] ? status : 'new';
  const spec = CHECK_STATUS_INFO[key];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${spec.badgeClass}`}
    >
      <span className={`h-2 w-2 shrink-0 rounded-full ${spec.dotClass}`} aria-hidden="true" />
      <span>{short ? spec.shortLabel : spec.label}</span>
    </span>
  );
}

/**
 * Captured alert camera snapshot with calibrated behavior-colored bounding box overlay
 * at `(lastKnownX, lastKnownY)` and explicit `aspect-video` sizing to prevent CLS.
 * Shows an honest empty frame when no snapshot was attached.
 */
export function AlertSnapshotView({ alert, compact = false }) {
  if (!alert) return null;

  const info = BEHAVIOR_INFO[alert.behaviorType] || BEHAVIOR_INFO.unclassified;
  const hasCoords =
    alert.lastKnownX !== null &&
    alert.lastKnownX !== undefined &&
    alert.lastKnownY !== null &&
    alert.lastKnownY !== undefined;

  const normX = hasCoords ? Math.min(0.92, Math.max(0.08, Number(alert.lastKnownX))) : 0.5;
  const normY = hasCoords ? Math.min(0.88, Math.max(0.12, Number(alert.lastKnownY))) : 0.5;

  const svgW = 320;
  const svgH = 180;
  const boxW = 54;
  const boxH = 44;
  const cx = normX * svgW;
  const cy = normY * svgH;
  const boxX = Math.min(svgW - boxW - 8, Math.max(8, cx - boxW / 2));
  const boxY = Math.min(svgH - boxH - 8, Math.max(8, cy - boxH / 2));
  const tagY = boxY > 22 ? boxY - 6 : boxY + boxH + 13;

  return (
    <div className="overflow-hidden rounded-[14px] border border-rule bg-card">
      {!compact && (
        <div className="flex items-center justify-between gap-2 border-b border-rule bg-cream px-3 py-1.5 font-mono text-[11px] font-semibold text-muted">
          <span className="truncate">CAPTURED SNAPSHOT · {alert.cameraName || 'Pen Camera'}</span>
          <span className="shrink-0">TRACK #{alert.trackId}</span>
        </div>
      )}

      {alert.snapshotData ? (
        <div className="relative aspect-video w-full overflow-hidden bg-charcoal">
          <img
            src={alert.snapshotData}
            alt={`Captured camera snapshot for ${info.possibleLabel} on ${
              alert.cameraName || 'pen camera'
            }, Track #${alert.trackId}`}
            loading="lazy"
            decoding="async"
            className="block h-full w-full object-cover"
          />

          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <rect
              x={boxX}
              y={boxY}
              width={boxW}
              height={boxH}
              rx="6"
              fill={info.boxFill}
              stroke={info.boxStroke}
              strokeWidth="2.4"
            />
            <circle
              cx={cx}
              cy={cy}
              r="3.8"
              fill={info.boxStroke}
              stroke={tokens.colors.card}
              strokeWidth="1.4"
            />
            <rect
              x={Math.min(svgW - 88, Math.max(8, boxX))}
              y={tagY - 11}
              width="82"
              height="15"
              rx="4"
              fill={tokens.colors.videoTagBg}
            />
            <text
              x={Math.min(svgW - 84, Math.max(12, boxX + 4))}
              y={tagY - 1}
              fill={tokens.colors.card}
              fontSize="8.5"
              fontWeight="700"
              fontFamily="IBM Plex Mono, monospace"
            >
              TRACK #{alert.trackId}
            </text>
          </svg>

          <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex flex-wrap items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-videoTagBg px-2 py-0.5 font-mono text-[10px] font-semibold text-card">
              <span className={`h-2 w-2 rounded-[2px] ${info.dotClass}`} />
              <span>{info.possibleLabel}</span>
            </span>
            <span className="rounded-md bg-videoTagBg px-2 py-0.5 font-mono text-[10px] text-card">
              {formatManilaDateTime(alert.detectedAt)}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex aspect-video w-full flex-col items-center justify-center gap-1 bg-ivory p-4 text-center">
          <p className="text-xs font-semibold text-charcoal">No camera snapshot attached</p>
          <p className="text-[11px] text-muted">
            Use the pen floor plot and live camera view to locate Track #{alert.trackId}.
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Pen-coordinate detection visualizer built strictly from real alert coordinates
 * (`lastKnownX`, `lastKnownY`, and 60-second 1Hz `trail`), rendering each behavior's
 * distinct bounding-box color and forest-green pre-alert movement path.
 */
export function FlaggedPenMapSvg({
  trail = [],
  lastKnownX = null,
  lastKnownY = null,
  behaviorType = 'isolation',
  cameraName = 'Camera',
  trackId = null
}) {
  const width = 320;
  const height = 190;
  const pad = 18;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;

  const hasCoords =
    (lastKnownX !== null && lastKnownX !== undefined && lastKnownY !== null && lastKnownY !== undefined) ||
    (Array.isArray(trail) && trail.length > 0);

  const clampedPts = Array.isArray(trail)
    ? trail.map((pt) => {
        const cx = pad + Math.min(1, Math.max(0, Number(pt.x))) * innerW;
        const cy = pad + Math.min(1, Math.max(0, Number(pt.y))) * innerH;
        return { cx, cy };
      })
    : [];

  const polylineStr = clampedPts.map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(' ');

  const rawEndX =
    lastKnownX !== null && lastKnownX !== undefined
      ? Number(lastKnownX)
      : trail.length > 0
        ? Number(trail[trail.length - 1].x)
        : 0.5;
  const rawEndY =
    lastKnownY !== null && lastKnownY !== undefined
      ? Number(lastKnownY)
      : trail.length > 0
        ? Number(trail[trail.length - 1].y)
        : 0.5;

  const endX = pad + Math.min(1, Math.max(0, rawEndX)) * innerW;
  const endY = pad + Math.min(1, Math.max(0, rawEndY)) * innerH;

  const boxSize = 44;
  const boxX = Math.min(width - pad - boxSize, Math.max(pad, endX - boxSize / 2));
  const boxY = Math.min(height - pad - boxSize, Math.max(pad, endY - boxSize / 2));

  const info = BEHAVIOR_INFO[behaviorType] || BEHAVIOR_INFO.unclassified;

  return (
    <div className="cs-drafting-grid overflow-hidden rounded-[14px] border border-rule">
      <div className="flex items-center justify-between gap-2 border-b border-rule bg-cream px-3 py-1.5 font-mono text-[11px] font-semibold text-muted">
        <span className="truncate">{cameraName}</span>
        <span>
          {trackId !== null && trackId !== undefined ? `TRACK #${trackId}` : 'PEN COORDINATES'}
        </span>
      </div>

      {hasCoords ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Pen floor plot showing flagged bird marker for ${info.possibleLabel}`}
          className="block h-auto w-full"
        >
          <line
            x1={width / 2}
            y1={pad}
            x2={width / 2}
            y2={height - pad}
            stroke={tokens.colors.rule}
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <line
            x1={pad}
            y1={height / 2}
            x2={width - pad}
            y2={height / 2}
            stroke={tokens.colors.rule}
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          <path
            d={`M${pad} ${pad + 10} V${pad} H${pad + 10} M${width - pad - 10} ${pad} H${width - pad} V${pad + 10} M${pad} ${height - pad - 10} V${height - pad} H${pad + 10} M${width - pad - 10} ${height - pad} H${width - pad} V${height - pad - 10}`}
            fill="none"
            stroke={tokens.colors.subtle}
            strokeWidth="1.25"
          />

          {polylineStr && (
            <polyline
              fill="none"
              stroke={tokens.colors.forest}
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylineStr}
            />
          )}

          {clampedPts.length > 1 && (
            <circle
              cx={clampedPts[0].cx}
              cy={clampedPts[0].cy}
              r="3.5"
              fill={tokens.colors.sage}
              stroke={tokens.colors.forest}
              strokeWidth="1.5"
            />
          )}

          <rect
            x={boxX}
            y={boxY}
            width={boxSize}
            height={boxSize}
            rx="8"
            fill={info.boxFill}
            stroke={info.boxStroke}
            strokeWidth="2.2"
            strokeDasharray="5 3"
          />
          <circle
            cx={endX}
            cy={endY}
            r="5.5"
            fill={info.boxStroke}
            stroke={tokens.colors.card}
            strokeWidth="1.75"
          />

          <text
            x={pad + 4}
            y={height - 6}
            fill={tokens.colors.muted}
            fontSize="9.5"
            fontFamily="IBM Plex Mono, monospace"
          >
            XY ({rawEndX.toFixed(2)}, {rawEndY.toFixed(2)}) · {clampedPts.length}s TRAIL · {info.colorLabel.toUpperCase()}
          </text>
        </svg>
      ) : (
        <div className="flex h-36 items-center justify-center p-4 text-center text-xs text-muted">
          No pen coordinates recorded for this alert.
        </div>
      )}
    </div>
  );
}

/**
 * Interactive Top-Down Pen Map for the real Live Monitoring Dashboard.
 * Plots strictly real alerts in their distinct per-behavior bounding-box colors;
 * clicking any marker selects that bird and updates the clean farmer inspection detail panel.
 */
export function InteractivePenMap({ alerts = [], selectedCameraName = 'Pen Camera' }) {
  const plottedAlerts = alerts.filter(
    (a) =>
      (a.lastKnownX !== null && a.lastKnownX !== undefined && a.lastKnownY !== null && a.lastKnownY !== undefined) ||
      (Array.isArray(a.trail) && a.trail.length > 0)
  );

  const [selectedId, setSelectedId] = useState(plottedAlerts[0]?.id || null);

  useEffect(() => {
    if (!plottedAlerts.some((a) => a.id === selectedId)) {
      setSelectedId(plottedAlerts[0]?.id || null);
    }
  }, [alerts, selectedId, plottedAlerts]);

  const activeAlert = plottedAlerts.find((a) => a.id === selectedId) || plottedAlerts[0] || null;

  if (!activeAlert) {
    return null;
  }

  const info = BEHAVIOR_INFO[activeAlert.behaviorType] || BEHAVIOR_INFO.unclassified;

  const activeTrailPts = Array.isArray(activeAlert.trail)
    ? activeAlert.trail
        .map((pt) => {
          const cx = 6 + Math.min(1, Math.max(0, Number(pt.x))) * 88;
          const cy = 8 + Math.min(1, Math.max(0, Number(pt.y))) * 84;
          return `${cx.toFixed(1)},${cy.toFixed(1)}`;
        })
        .join(' ')
    : '';

  return (
    <article className="cs-card overflow-hidden">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-cream px-4 py-3 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <BehaviorBadge type={activeAlert.behaviorType} showPossible />
          <CheckStatusBadge status={activeAlert.checkStatus || 'new'} short />
          <span className="font-mono text-xs font-semibold text-muted">
            TRACK #{activeAlert.trackId}
          </span>
        </div>

        <span className="font-mono text-[11px] font-semibold text-muted">
          {plottedAlerts.length > 1
            ? `Tap any marker (${plottedAlerts.length} plotted)`
            : info.colorLabel}
        </span>
      </div>

      {/* Interactive Top-Down Pen Map + Clean Detail Panel */}
      <div className="grid grid-cols-1 gap-5 bg-card p-4 sm:p-5 xl:grid-cols-12 xl:items-center">
        {/* Left: Interactive Top-Down Pen Map */}
        <div className="space-y-2.5 xl:col-span-6">
          <div className="cs-drafting-grid relative aspect-[16/10] w-full overflow-hidden rounded-[14px] border border-rule">
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <line x1="50" y1="6" x2="50" y2="94" stroke={tokens.colors.rule} strokeWidth="0.4" strokeDasharray="2 2" />
              <line x1="6" y1="50" x2="94" y2="50" stroke={tokens.colors.rule} strokeWidth="0.4" strokeDasharray="2 2" />
              {activeTrailPts && (
                <polyline
                  fill="none"
                  stroke={tokens.colors.forest}
                  strokeWidth="1.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={activeTrailPts}
                />
              )}
            </svg>

            <span className="pointer-events-none absolute left-3 top-2.5 right-3 truncate font-mono text-[10px] font-semibold uppercase text-muted">
              {activeAlert.cameraName || selectedCameraName} · PEN FLOOR
            </span>

            {/* Clickable real alert markers in distinct per-behavior bounding colors */}
            {plottedAlerts.map((item) => {
              const itemInfo = BEHAVIOR_INFO[item.behaviorType] || BEHAVIOR_INFO.unclassified;
              const rx = item.lastKnownX ?? item.trail?.[item.trail.length - 1]?.x ?? 0.5;
              const ry = item.lastKnownY ?? item.trail?.[item.trail.length - 1]?.y ?? 0.5;
              const leftPct = 6 + Math.min(1, Math.max(0, Number(rx))) * 88;
              const topPct = 14 + Math.min(1, Math.max(0, Number(ry))) * 74;
              const selected = item.id === activeAlert.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`Inspect Track #${item.trackId}, ${itemInfo.possibleLabel}`}
                  onClick={() => setSelectedId(item.id)}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-lg"
                >
                  <span
                    className={`flex items-center justify-center rounded-[8px] border-2 font-mono text-[10px] font-bold ${itemInfo.markerClass} ${
                      selected ? 'h-9 w-10 shadow-floating' : 'h-7 w-8 opacity-90'
                    }`}
                  >
                    #{item.trackId}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Clean Per-Behavior Box Key */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted">
            {BEHAVIOR_TYPES.map((type) => {
              const b = BEHAVIOR_INFO[type];
              return (
                <span key={type} className="inline-flex items-center gap-1">
                  <span className={`h-2 w-2 rounded-[2px] ${b.dotClass}`} />
                  <span>{b.label}</span>
                </span>
              );
            })}
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-forest" />
              <span>60s Trail</span>
            </span>
          </div>
        </div>

        {/* Right: Selected Bird Inspection Detail Panel */}
        <div className="space-y-4 xl:col-span-6">
          <div className="space-y-1.5">
            <p className={`font-mono text-xs font-semibold uppercase tracking-wider ${info.textClass}`}>
              {info.possibleLabel} · TRACK #{activeAlert.trackId}
            </p>
            <p className="text-base font-bold leading-snug text-charcoal sm:text-lg">
              {info.plainSummary}
            </p>
            <p className="text-sm leading-relaxed text-muted">{info.guidance}</p>
          </div>

          <dl className="grid grid-cols-1 gap-3 rounded-[12px] border border-rule bg-ivory p-3.5 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-mono uppercase text-muted">Camera</dt>
              <dd className="mt-0.5 font-semibold text-charcoal">
                {activeAlert.cameraName || selectedCameraName}
              </dd>
            </div>
            <div>
              <dt className="font-mono uppercase text-muted">Pen Area</dt>
              <dd className="mt-0.5 font-semibold text-charcoal">
                {activeAlert.locationLabel || 'Pen view'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-mono uppercase text-muted">Detected (Asia/Manila)</dt>
              <dd className="mt-0.5 font-mono font-medium text-charcoal">
                {formatManilaDateTime(activeAlert.detectedAt)}
              </dd>
            </div>
          </dl>

          {activeAlert.checkNote && (
            <div className="rounded-[10px] border border-rule bg-cream px-3.5 py-2.5 text-xs text-charcoal">
              <span className="font-semibold text-forest">
                {activeAlert.checkedByUsername || 'Shift teammate'}:
              </span>{' '}
              <span>{activeAlert.checkNote}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              to={`/alerts?alert=${encodeURIComponent(activeAlert.id)}`}
              className="cs-btn-primary cs-touch px-5 py-2 text-sm"
            >
              <span>Inspect snapshot &amp; check</span>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * Single-alert Flagged Chicken Visualization Card (kept for standalone alert summaries).
 */
export function FlaggedChickenCard({
  alert,
  onInspectDetails,
  showCameraLink = true,
  compact = false
}) {
  if (!alert) return null;

  const info = BEHAVIOR_INFO[alert.behaviorType] || BEHAVIOR_INFO.unclassified;

  return (
    <article className="cs-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-cream px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <BehaviorBadge type={alert.behaviorType} showPossible />
          <span className="font-mono text-xs font-semibold text-muted">
            TRACK #{alert.trackId}
          </span>
        </div>

        <span className="font-mono text-[11px] font-semibold text-muted">{info.colorLabel}</span>
      </div>

      <div
        className={`grid grid-cols-1 gap-4 p-4 ${compact ? '' : 'md:grid-cols-12 md:items-center'}`}
      >
        <div className={compact ? '' : 'md:col-span-6'}>
          <FlaggedPenMapSvg
            trail={alert.trail}
            lastKnownX={alert.lastKnownX}
            lastKnownY={alert.lastKnownY}
            behaviorType={alert.behaviorType}
            cameraName={alert.cameraName || 'Pen Camera'}
            trackId={alert.trackId}
          />
        </div>

        <div className={`space-y-3 ${compact ? '' : 'md:col-span-6'}`}>
          <div className="space-y-1">
            <p className={`font-mono text-xs font-semibold uppercase tracking-wider ${info.textClass}`}>
              {info.possibleLabel}
            </p>
            <p className="text-base font-semibold leading-snug text-charcoal">
              {info.plainSummary}
            </p>
            <p className="text-sm leading-relaxed text-muted">{info.guidance}</p>
          </div>

          <dl className="grid grid-cols-1 gap-2 rounded-[10px] border border-rule bg-ivory p-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="font-mono uppercase text-muted">Camera</dt>
              <dd className="mt-0.5 font-semibold text-charcoal">
                {alert.cameraName || 'Assigned camera'}
              </dd>
            </div>
            <div>
              <dt className="font-mono uppercase text-muted">Pen Area</dt>
              <dd className="mt-0.5 font-semibold text-charcoal">
                {alert.locationLabel || 'Pen view'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-mono uppercase text-muted">Detected (Asia/Manila)</dt>
              <dd className="mt-0.5 font-mono font-medium text-charcoal">
                {formatManilaDateTime(alert.detectedAt)}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {onInspectDetails && (
              <button
                type="button"
                onClick={() => onInspectDetails(alert)}
                className="cs-btn-primary px-4 py-2 text-sm"
              >
                <span>Inspect pen trail</span>
              </button>
            )}
            {showCameraLink && alert.cameraId && (
              <Link
                to={`/dashboard?camera=${encodeURIComponent(alert.cameraId)}`}
                className="cs-btn-secondary cs-touch px-3.5 py-2 text-sm"
              >
                <span>Open live camera</span>
                <ArrowUpRight className="h-4 w-4 text-forest" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
