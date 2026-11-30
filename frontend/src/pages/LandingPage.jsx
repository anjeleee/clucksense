import React, { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X, ArrowLeft, ArrowRight, AlertTriangle, Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { BrandMark, BrandWordmark } from '../components/BrandMark.jsx';
import { LoginModal } from '../components/LoginModal.jsx';
import { LegalModal } from '../components/LegalModal.jsx';
import {
  LandingPreviewWindow,
  MacWindowChrome,
  StreamStatusPill
} from '../components/LiveMonitoringPreview.jsx';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import { useAppInstall } from '../hooks/useAppInstall.js';
import { tokens } from '../theme/tokens.js';
import { t } from '../i18n/index.js';
import {
  HERO_STAT_TILES,
  STORYBOARD_STEPS,
  BEHAVIOR_SPECS,
  UNCLASSIFIED_NOTE,
  FARM_TEAM_CARDS,
  SAMPLE_LIVE_FRAME,
  SAMPLE_SMS
} from '../data/landingSampleData.ts';

/**
 * Clean visual mockup shown inside the interactive 4-step workflow timeline
 * (01 Monitor, 02 Detect, 03 Flag, 04 Review).
 */
function WorkflowVisualStage({ type }) {
  if (type === 'watch') {
    return (
      <div className="cs-window-frame overflow-hidden">
        <MacWindowChrome
          addressLabel="clucksense.farm / live / house-1"
          rightSlot={<StreamStatusPill state="live" liveLabel="Live" />}
        />
        <div className="grid grid-cols-1 bg-card sm:grid-cols-12">
          <div className="border-b border-rule bg-ivory p-4 sm:col-span-4 sm:border-b-0 sm:border-r">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
              Farm Cameras
            </p>
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between rounded-[10px] border border-forest bg-sage px-3 py-2 text-xs font-semibold text-charcoal">
                <span>Camera 2</span>
                <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-between rounded-[10px] px-3 py-2 text-xs font-medium text-muted">
                <span>Camera 1 · North</span>
                <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-between rounded-[10px] px-3 py-2 text-xs font-medium text-muted">
                <span>Camera 3 · South</span>
                <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
              </div>
            </div>
            <div className="mt-4 border-t border-rule pt-3">
              <p className="font-mono text-[10px] uppercase text-muted">In Camera View</p>
              <p className="mt-0.5 font-mono text-2xl font-bold text-charcoal">14</p>
            </div>
          </div>

          <div className="p-4 sm:col-span-8">
            <div className="relative aspect-[16/10] overflow-hidden rounded-[12px] border border-rule bg-charcoal">
              <img
                src={SAMPLE_LIVE_FRAME.imageUrl}
                alt="Sample live pen camera view showing broiler chickens in a clean poultry house"
                loading="lazy"
                className="h-full w-full object-cover"
              />
              <span className="absolute left-3 top-3 rounded-full bg-videoTagBg px-2.5 py-1 font-mono text-[10px] font-semibold text-card">
                CAM-02 · MJPEG LIVE
              </span>
            </div>
            <p className="mt-2.5 text-xs text-muted">
              Simple pen camera switching on phone or desktop with live counts per camera view.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'flag') {
    return (
      <div className="cs-window-frame overflow-hidden">
        <MacWindowChrome
          addressLabel="clucksense.farm / detections / track-14"
          rightSlot={
            <span className="inline-flex items-center gap-1 rounded-full border border-warningBorder bg-warningTint px-2.5 py-0.5 text-[11px] font-semibold text-charcoal">
              <AlertTriangle className="h-3 w-3 text-warningText" aria-hidden="true" />
              <span>Pattern detected</span>
            </span>
          }
        />
        <div className="space-y-4 bg-card p-5">
          <div className="relative aspect-[16/9] overflow-hidden rounded-[12px] border border-rule bg-charcoal">
            <img
              src={SAMPLE_LIVE_FRAME.imageUrl}
              alt="Pen floor sample illustrating an orange warning bounding box and movement trail around an isolated bird"
              loading="lazy"
              className="h-full w-full object-cover object-right"
            />
            <svg
              viewBox="0 0 1000 562"
              preserveAspectRatio="xMidYMid slice"
              role="img"
              aria-label="Soft orange bounding box and 60-second pre-alert trail pointing to Track #14"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <polyline
                points="560,266 635,246 702,222 746,208"
                fill="none"
                stroke={tokens.colors.warning}
                strokeWidth="4"
                strokeDasharray="10 7"
                strokeLinecap="round"
              />
              <rect
                x="742"
                y="172"
                width="90"
                height="68"
                rx="10"
                fill={tokens.colors.boxOrangeFill}
                stroke={tokens.colors.warning}
                strokeWidth="4"
              />
              <rect x="742" y="140" width="110" height="26" rx="6" fill={tokens.colors.warning} />
              <text
                x="754"
                y="158"
                fill={tokens.colors.charcoal}
                fontSize="14"
                fontWeight="700"
                fontFamily="IBM Plex Mono, monospace"
              >
                TRACK #14
              </text>
            </svg>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-bold text-charcoal">Possible isolation · Track #14</p>
              <p className="text-muted">Separated away from the main group along the right floor area</p>
            </div>
            <span className="font-mono font-semibold text-forest">60s trail captured</span>
          </div>
        </div>
      </div>
    );
  }

  if (type === 'alert') {
    return (
      <div className="cs-window-frame overflow-hidden">
        <MacWindowChrome
          addressLabel="clucksense.farm / alerts / flagged"
          rightSlot={<span className="font-mono text-[11px] text-muted">3:42 PM PHT</span>}
        />
        <div className="grid grid-cols-1 gap-5 bg-card p-5 sm:grid-cols-12 sm:items-center">
          <div className="space-y-3 sm:col-span-7">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-forest">
              Dashboard Warning · Live
            </p>
            <div className="rounded-[14px] border border-warningBorder bg-warningTint p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-warningBorder bg-card px-2.5 py-0.5 text-xs font-semibold text-charcoal">
                  <AlertTriangle className="h-3.5 w-3.5 text-warningText" aria-hidden="true" />
                  <span>Possible isolation</span>
                </span>
                <span className="font-mono text-xs text-muted">3:42 PM</span>
              </div>
              <p className="text-sm font-bold text-charcoal">Camera 2 · Grower House 1, South Bay</p>
              <p className="text-xs font-medium text-warningText">Possible anomaly, please inspect</p>
            </div>
          </div>

          <div className="rounded-[18px] border border-rule bg-ivory p-4 space-y-3 sm:col-span-5">
            <div className="flex items-center justify-between border-b border-rule pb-2 text-xs">
              <span className="font-bold text-charcoal">SMS Alert</span>
              <span className="font-mono text-[10px] text-muted">ON DUTY</span>
            </div>
            <div className="rounded-[12px] border border-rule bg-card p-3 text-xs font-medium leading-relaxed text-charcoal shadow-card">
              {SAMPLE_SMS.message}
            </div>
            <p className="font-mono text-[10px] text-muted">Masked recipient: 0917*****23</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="cs-window-frame overflow-hidden">
      <MacWindowChrome
        addressLabel="clucksense.farm / alerts / review"
        rightSlot={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-sage px-2.5 py-0.5 text-[11px] font-semibold text-charcoal">
            <span className="h-1.5 w-1.5 rounded-full bg-forest" aria-hidden="true" />
            <span>Physical check</span>
          </span>
        }
      />
      <div className="grid grid-cols-1 gap-5 bg-card p-5 sm:grid-cols-12 sm:items-center">
        <div className="cs-drafting-grid rounded-[14px] border border-rule p-3 sm:col-span-6">
          <svg
            viewBox="0 0 240 160"
            role="img"
            aria-label="Pen floor coordinate map plotting the 60-second trail and flagged bird location for physical inspection"
            className="block h-auto w-full"
          >
            <polyline
              points="46,112 88,98 134,82 178,60"
              fill="none"
              stroke={tokens.colors.forest}
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <rect
              x="154"
              y="36"
              width="48"
              height="48"
              rx="8"
              fill={tokens.colors.warningTint}
              fillOpacity="0.72"
              stroke={tokens.colors.warning}
              strokeWidth="2"
              strokeDasharray="5 3"
            />
            <circle cx="178" cy="60" r="6" fill={tokens.colors.warning} stroke={tokens.colors.card} strokeWidth="2" />
            <text x="14" y="148" fill={tokens.colors.muted} fontSize="10" fontFamily="IBM Plex Mono, monospace">
              PEN XY (0.79, 0.37) · CAM-02
            </text>
          </svg>
        </div>

        <div className="space-y-3 sm:col-span-6">
          <div className="space-y-2.5">
            <div className="flex items-start gap-2.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-forest" aria-hidden="true" />
              <p className="text-sm font-semibold text-charcoal">Go to Grower House 1, South Bay</p>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
              <p className="text-sm font-semibold text-charcoal">Inspect flagged bird near right floor area</p>
            </div>
          </div>
          <p className="rounded-[10px] border border-rule bg-ivory px-3 py-2 font-mono text-[11px] font-medium text-muted">
            WARNING INDICATOR · NOT A DIAGNOSIS
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Minimalist scientific top-down pen diagram illustrating each behavioral indicator clearly
 * for farmers (green normal chickens, soft-orange flagged chicken + spatial cue).
 */
function BehaviorScientificDiagram({ type }) {
  if (type === 'isolation') {
    return (
      <svg
        viewBox="0 0 420 200"
        role="img"
        aria-label="Top-down pen diagram showing normal green chickens clustered on the left and one isolated chicken highlighted in soft orange on the right"
        className="block h-auto w-full"
      >
        <rect x="8" y="8" width="404" height="184" rx="14" fill={tokens.colors.ivory} stroke={tokens.colors.rule} strokeWidth="1.25" />
        <line x1="36" y1="54" x2="210" y2="54" stroke={tokens.colors.ruleStrong} strokeWidth="1" strokeDasharray="4 4" />
        <line x1="36" y1="152" x2="210" y2="152" stroke={tokens.colors.ruleStrong} strokeWidth="1" strokeDasharray="4 4" />
        <text x="36" y="42" fill={tokens.colors.muted} fontSize="10" fontFamily="IBM Plex Mono, monospace">
          FEEDER &amp; DRINKER ZONE
        </text>
        {[
          [64, 82],
          [98, 72],
          [128, 96],
          [82, 118],
          [148, 78],
          [116, 128],
          [172, 108],
          [156, 134]
        ].map(([cx, cy], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy} r="11" fill={tokens.colors.sage} stroke={tokens.colors.forest} strokeWidth="1.6" />
            <circle cx={cx} cy={cy} r="4" fill={tokens.colors.forest} />
          </g>
        ))}

        {/* Separation distance line */}
        <line x1="196" y1="102" x2="290" y2="96" stroke={tokens.colors.warning} strokeWidth="2" strokeDasharray="6 5" />

        {/* Flagged Isolated Bird */}
        <circle cx="328" cy="96" r="34" fill={tokens.colors.warningTint} stroke={tokens.colors.warning} strokeWidth="2" strokeDasharray="6 4" />
        <circle cx="328" cy="96" r="10" fill={tokens.colors.warning} stroke={tokens.colors.card} strokeWidth="2.5" />
        <text x="278" y="152" fill={tokens.colors.warningText} fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
          POSSIBLE ISOLATION
        </text>
      </svg>
    );
  }

  if (type === 'prolonged_inactivity') {
    return (
      <svg
        viewBox="0 0 420 200"
        role="img"
        aria-label="Top-down pen diagram showing surrounding green flock birds moving normally while one flagged orange bird remains still inside a stationary ring"
        className="block h-auto w-full"
      >
        <rect x="8" y="8" width="404" height="184" rx="14" fill={tokens.colors.ivory} stroke={tokens.colors.rule} strokeWidth="1.25" />
        {[
          [72, 64],
          [116, 136],
          [326, 66],
          [344, 134],
          [76, 140]
        ].map(([cx, cy], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy} r="10" fill={tokens.colors.sage} stroke={tokens.colors.forest} strokeWidth="1.6" />
            <circle cx={cx} cy={cy} r="3.5" fill={tokens.colors.forest} />
          </g>
        ))}

        {/* Stationary boundary rings (Cobalt Blue for Prolonged Inactivity) */}
        <circle cx="210" cy="96" r="54" fill={tokens.colors.alertInactivityTint} fillOpacity="0.8" stroke={tokens.colors.alertInactivityBorder} strokeWidth="1.5" strokeDasharray="5 4" />
        <rect x="180" y="66" width="60" height="60" rx="10" fill={tokens.colors.alertInactivityFill} stroke={tokens.colors.alertInactivity} strokeWidth="2.2" strokeDasharray="5 3" />
        <circle cx="210" cy="96" r="10" fill={tokens.colors.alertInactivity} stroke={tokens.colors.card} strokeWidth="2.5" />
        <text x="142" y="172" fill={tokens.colors.alertInactivityText} fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
          STATIONARY ZONE · STILL TOO LONG
        </text>
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 420 200"
      role="img"
      aria-label="Top-down pen diagram showing a sudden jagged red movement trail across the pen floor"
      className="block h-auto w-full"
    >
      <rect x="8" y="8" width="404" height="184" rx="14" fill={tokens.colors.ivory} stroke={tokens.colors.rule} strokeWidth="1.25" />
      {[
        [68, 136],
        [124, 148],
        [290, 144],
        [346, 132]
      ].map(([cx, cy], idx) => (
        <g key={idx}>
          <circle cx={cx} cy={cy} r="10" fill={tokens.colors.sage} stroke={tokens.colors.forest} strokeWidth="1.6" />
          <circle cx={cx} cy={cy} r="3.5" fill={tokens.colors.forest} />
        </g>
      ))}

      {/* Jagged Erratic Trail (Crimson Red for Erratic Movement) */}
      <polyline
        points="66,102 122,48 176,118 232,42 282,110 336,66"
        fill="none"
        stroke={tokens.colors.alertErratic}
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="66" cy="102" r="5" fill={tokens.colors.sage} stroke={tokens.colors.forest} strokeWidth="2" />
      <rect x="312" y="42" width="48" height="48" rx="10" fill={tokens.colors.alertErraticFill} stroke={tokens.colors.alertErratic} strokeWidth="2.2" strokeDasharray="5 3" />
      <circle cx="336" cy="66" r="9" fill={tokens.colors.alertErratic} stroke={tokens.colors.card} strokeWidth="2.5" />
      <text x="116" y="174" fill={tokens.colors.alertErraticText} fontSize="11" fontWeight="700" fontFamily="IBM Plex Mono, monospace">
        SHARP JAGGED PATH · POSSIBLE ERRATIC MOVEMENT
      </text>
    </svg>
  );
}

function useIsDesktop(queryStr = '(min-width: 1024px)') {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(queryStr).matches
      : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mql = window.matchMedia(queryStr);
    const onChange = (e) => setIsDesktop(e.matches);
    setIsDesktop(mql.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, [queryStr]);

  return isDesktop;
}

function BehaviorMockupPanel({ spec, behaviorUid }) {
  return (
    <div
      role="tabpanel"
      aria-labelledby={`${behaviorUid}-tab-${spec.id}`}
      className="cs-window-frame overflow-hidden bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule bg-cream px-4 py-3 sm:px-5 sm:py-3.5">
        <span className="font-mono text-xs font-semibold text-forest">{spec.monoLabel}</span>
        <span className="rounded-full border border-warningBorder bg-warningTint px-3 py-0.5 font-mono text-[11px] font-semibold text-warningText">
          Sample detection diagram
        </span>
      </div>

      <div className="space-y-4 p-4 sm:space-y-5 sm:p-8">
        <BehaviorScientificDiagram type={spec.id} />

        <div className="grid grid-cols-1 gap-4 border-t border-rule pt-4 sm:grid-cols-2 sm:pt-5">
          <div className="space-y-1">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
              What the camera detects
            </p>
            <p className="text-sm leading-relaxed text-charcoal">{spec.whatCameraSees}</p>
          </div>
          <div className="space-y-1">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-warningText">
              What to check in the pen
            </p>
            <p className="text-sm leading-relaxed text-charcoal">{spec.whatToCheck}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function FarmTeamMockupPanel({ card, teamUid }) {
  return (
    <div
      role="tabpanel"
      aria-labelledby={`${teamUid}-tab-${card.id}`}
      aria-live="polite"
      className="flex w-full items-center justify-center lg:min-h-[520px]"
    >
      {/* 01. Full-Scale Mini Dashboard Layout Preview */}
      {card.id === 'view-only' && (
        <div className="w-full rounded-[22px] border border-inkRule bg-ivory p-4 text-charcoal shadow-window sm:rounded-[24px] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3 sm:pb-4">
            <div className="flex items-center gap-3">
              <BrandWordmark className="text-base sm:text-lg" />
              <span className="hidden font-mono text-xs text-muted sm:inline">
                / Grower House 1
              </span>
            </div>
            <span className="rounded-full bg-sage px-3 py-1 font-mono text-xs font-semibold text-charcoal">
              Staff · View-only
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:min-h-[410px] sm:grid-cols-[148px_1fr] sm:gap-4">
            <div className="flex flex-col justify-between rounded-[14px] border border-rule bg-cream p-3 sm:rounded-[16px] sm:p-3.5">
              <div className="grid grid-cols-2 gap-3 sm:block sm:space-y-4">
                <div className="space-y-1">
                  <p className="px-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted sm:px-2.5">
                    Monitoring
                  </p>
                  <div className="rounded-[10px] bg-sage px-3 py-1.5 text-xs font-bold text-charcoal shadow-card sm:py-2">
                    Live
                  </div>
                  <div className="px-3 py-1 text-xs font-semibold text-muted sm:py-2">Alerts</div>
                  <div className="px-3 py-1 text-xs font-semibold text-muted sm:py-2">History</div>
                </div>

                <div className="space-y-1">
                  <p className="px-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted sm:px-2.5">
                    Shift
                  </p>
                  <div className="px-3 py-1 text-xs font-semibold text-muted sm:py-2">My Duty</div>
                </div>
              </div>

              <div className="mt-3 border-t border-rule pt-2.5 sm:mt-6 sm:pt-3">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Settings locked
                </p>
                <p className="mt-0.5 text-[11px] text-muted">Manager &amp; admin only</p>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-3">
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="rounded-[12px] border border-rule bg-card px-3.5 py-2.5 shadow-card sm:rounded-[14px] sm:px-4 sm:py-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                    In camera view
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-charcoal sm:text-2xl">412</p>
                </div>
                <div className="rounded-[12px] border border-warningBorder bg-warningTint px-3.5 py-2.5 sm:rounded-[14px] sm:px-4 sm:py-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-warningText">
                    Active alerts
                  </p>
                  <p className="mt-1 font-mono text-xl font-bold text-charcoal sm:text-2xl">1</p>
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between space-y-2.5 rounded-[14px] border border-rule bg-card p-3.5 shadow-card sm:space-y-3 sm:rounded-[16px] sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-charcoal">
                    <span className="h-2 w-2 rounded-full bg-forest" aria-hidden="true" />
                    <span>Camera 2 · South Bay</span>
                  </span>
                  <span className="rounded-full bg-sage px-2.5 py-0.5 font-mono text-[10px] font-semibold text-charcoal">
                    Live
                  </span>
                </div>

                <div className="cs-drafting-grid flex flex-1 items-center justify-between rounded-[12px] border border-rule px-4 py-6 sm:px-5 sm:py-8">
                  <span className="grid grid-cols-3 gap-2" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-forest sm:h-3 sm:w-3" />
                    <span className="h-2.5 w-2.5 rounded-full bg-forest/80 sm:h-3 sm:w-3" />
                    <span className="h-2.5 w-2.5 rounded-full bg-forest sm:h-3 sm:w-3" />
                    <span className="h-2.5 w-2.5 rounded-full bg-forest/70 sm:h-3 sm:w-3" />
                    <span className="h-2.5 w-2.5 rounded-full bg-forest sm:h-3 sm:w-3" />
                    <span className="h-2.5 w-2.5 rounded-full bg-forest/85 sm:h-3 sm:w-3" />
                  </span>

                  <span className="inline-flex items-center gap-2 rounded-full border border-warningBorder bg-warningTint px-3 py-1 font-mono text-xs font-semibold text-warningText sm:px-3.5 sm:py-1.5">
                    <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
                    <span>#14 Flagged</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span className="font-medium text-charcoal">Possible isolation · Track #14</span>
                  <span className="font-mono text-[11px]">3:42 PM PHT</span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-[12px] border border-rule bg-card px-4 py-2.5 text-xs sm:py-3">
                <span className="font-semibold text-charcoal">Staff Account Access</span>
                <span className="font-mono text-[11px] font-semibold text-forest">Read-only</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 02. Realistic Smartphone Hardware PWA Mockup */}
      {card.id === 'mobile-pwa' && (
        <div className="relative mx-auto w-full max-w-[280px] sm:max-w-[300px]">
          <span aria-hidden="true" className="absolute -left-[4px] top-24 h-8 w-[4px] rounded-l-full bg-inkRule" />
          <span aria-hidden="true" className="absolute -left-[4px] top-36 h-12 w-[4px] rounded-l-full bg-inkRule" />
          <span aria-hidden="true" className="absolute -left-[4px] top-52 h-12 w-[4px] rounded-l-full bg-inkRule" />
          <span aria-hidden="true" className="absolute -right-[4px] top-36 h-16 w-[4px] rounded-r-full bg-inkRule" />

          <div className="rounded-[44px] border-[5px] border-inkRule bg-charcoal p-2.5 shadow-window">
            <div className="flex min-h-[470px] flex-col justify-between overflow-hidden rounded-[34px] bg-ivory px-4 pb-3.5 pt-3 text-charcoal sm:min-h-[548px]">
              <div>
                <div className="mb-3.5 flex items-center justify-between px-1 font-mono text-[10px] font-semibold text-charcoal sm:mb-4">
                  <span>9:41</span>
                  <span
                    className="flex h-4 w-20 items-center justify-end rounded-full bg-charcoal px-1.5"
                    aria-hidden="true"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-forest" />
                  </span>
                  <span>5G</span>
                </div>

                <div className="mb-3.5 flex items-center justify-between border-b border-rule pb-2.5 sm:mb-4 sm:pb-3">
                  <BrandWordmark className="text-base" />
                  <span className="rounded-full bg-cream px-2.5 py-0.5 font-mono text-[10px] font-semibold text-muted">
                    Home App
                  </span>
                </div>

                <div className="space-y-2 rounded-[16px] border border-rule bg-card p-3 shadow-card sm:p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-muted">
                      Daily Shift Status
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-sage px-2.5 py-0.5 text-[11px] font-semibold text-charcoal">
                      <span className="h-1.5 w-1.5 rounded-full bg-forest" aria-hidden="true" />
                      <span>On duty</span>
                    </span>
                  </div>
                  <p className="text-sm font-bold text-charcoal">Grower House 1 · 2 cams online</p>
                </div>

                <div className="mt-2.5 space-y-2 rounded-[16px] border border-rule bg-card p-3 shadow-card sm:mt-3 sm:p-3.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-semibold text-charcoal">
                      Camera 2 · South Bay
                    </span>
                    <span className="font-mono font-bold text-forest">412 birds</span>
                  </div>
                  <div className="cs-drafting-grid flex items-center justify-between rounded-[10px] border border-rule px-3 py-4 sm:px-3.5 sm:py-5">
                    <span className="flex items-center gap-1.5" aria-hidden="true">
                      <span className="h-2.5 w-2.5 rounded-full bg-forest" />
                      <span className="h-2.5 w-2.5 rounded-full bg-forest" />
                      <span className="h-2.5 w-2.5 rounded-full bg-forest/75" />
                    </span>
                    <span className="rounded-full border border-warningBorder bg-warningTint px-2.5 py-0.5 font-mono text-[10px] font-semibold text-warningText">
                      #14 Flagged
                    </span>
                  </div>
                </div>

                <div className="mt-2.5 rounded-[14px] border border-warningBorder bg-warningTint px-3.5 py-2.5 sm:mt-3 sm:py-3">
                  <p className="text-xs font-bold text-warningText">Possible isolation · Camera 2</p>
                  <p className="mt-0.5 font-mono text-[10px] text-muted">
                    3:42 PM PHT · Tap to inspect
                  </p>
                </div>
              </div>

              <div className="pt-3.5 sm:pt-4">
                <div className="grid grid-cols-3 border-t border-rule pt-2.5 text-center font-mono text-[11px] font-semibold sm:pt-3">
                  <span className="text-forest">Live</span>
                  <span className="text-muted">Alerts</span>
                  <span className="text-muted">Duty</span>
                </div>
                <div className="mx-auto mt-3 h-1 w-24 rounded-full bg-charcoal/25" aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 03. Standalone Alert Card with Physical Inspection Steps */}
      {card.id === 'warning-not-diagnosis' && (
        <div className="w-full space-y-4 rounded-[22px] border border-warningBorder bg-ivory p-5 text-charcoal shadow-window sm:space-y-5 sm:rounded-[24px] sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3.5 sm:pb-4">
            <span className="font-mono text-xs font-semibold text-charcoal">
              Inspection Guidance
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-warningBorder bg-warningTint px-3 py-1 text-xs font-semibold text-warningText">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Warning indicator</span>
            </span>
          </div>

          <div className="space-y-2 rounded-[16px] border border-warningBorder bg-warningTint p-4 sm:rounded-[18px] sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-base font-bold text-charcoal sm:text-lg">
                Possible isolation · Track #14
              </p>
              <span className="font-mono text-xs font-medium text-muted">3:42 PM PHT</span>
            </div>
            <p className="text-sm font-medium text-charcoal">
              Camera 2 · Grower House 1, South Bay
            </p>
            <p className="text-xs font-semibold text-warningText">
              Possible anomaly, please inspect
            </p>
          </div>

          <div className="space-y-3 rounded-[16px] border border-rule bg-card p-4 sm:p-5">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-forest">
              Recommended Pen Check
            </p>
            <ol className="space-y-2 text-sm text-charcoal sm:space-y-2.5">
              <li className="flex items-start gap-2.5">
                <span className="pt-0.5 font-mono text-xs font-semibold text-forest">01</span>
                <span>Walk to Grower House 1, South Bay right open floor.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="pt-0.5 font-mono text-xs font-semibold text-forest">02</span>
                <span>Inspect the bird&apos;s posture, movement, and access to feed or water.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="pt-0.5 font-mono text-xs font-semibold text-forest">03</span>
                <span>Mark the alert checked once your physical round is complete.</span>
              </li>
            </ol>
          </div>

          <p className="text-xs leading-relaxed text-muted">
            Guides your team on where to inspect the pen in person. Never diagnoses illness or
            replaces veterinary care.
          </p>
        </div>
      )}
    </div>
  );
}

export function LandingPage() {
  const { user } = useAuth();
  const isDesktop = useIsDesktop();
  const { canInstall, installing, installStatus, promptInstall } = useAppInstall();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState(null);
  const [returnToLoginAfterLegal, setReturnToLoginAfterLegal] = useState(false);
  const [storyStepIndex, setStoryStepIndex] = useState(0);
  const [activeBehaviorIndex, setActiveBehaviorIndex] = useState(0);
  const [activeTeamIndex, setActiveTeamIndex] = useState(0);

  const menuTriggerRef = useRef(null);
  const mobileMenuRef = useRef(null);
  const storyTabRefs = useRef([]);
  const storyPanelRefs = useRef([]);
  const teamTabRefs = useRef([]);
  const storyUid = useId();
  const behaviorUid = useId();
  const teamUid = useId();

  usePageMetadata({
    title: 'CluckSense | See the Signs. Understand Your Flock.',
    description:
      'CluckSense helps farm teams monitor chicken behavior, identify unusual activity, and know which birds need closer attention.'
  });

  // Mobile menu: focus trap, Esc to close, restore focus to trigger
  useEffect(() => {
    if (!menuOpen) return undefined;

    const container = mobileMenuRef.current;
    const focusables = container
      ? Array.from(
          container.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')
        )
      : [];

    if (focusables.length > 0) {
      focusables[0].focus();
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
        menuTriggerRef.current?.focus();
        return;
      }

      if (event.key === 'Tab' && focusables.length > 0) {
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  // Sync storyboard tab if find-in-page opens a hidden="until-found" panel
  useEffect(() => {
    const cleanups = [];
    STORYBOARD_STEPS.forEach((step, idx) => {
      const panelEl = storyPanelRefs.current[idx];
      if (!panelEl) return;
      const onBeforeMatch = () => setStoryStepIndex(idx);
      panelEl.addEventListener('beforematch', onBeforeMatch);
      cleanups.push(() => panelEl.removeEventListener('beforematch', onBeforeMatch));
    });
    return () => cleanups.forEach((fn) => fn());
  }, []);

  function handleStoryTabKeyDown(event, index) {
    let nextIndex = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % STORYBOARD_STEPS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + STORYBOARD_STEPS.length) % STORYBOARD_STEPS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = STORYBOARD_STEPS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      setStoryStepIndex(nextIndex);
      const nextBtn = storyTabRefs.current[nextIndex];
      nextBtn?.focus();
      nextBtn?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    }
  }

  function handleTeamTabKeyDown(event, index) {
    let nextIndex = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      nextIndex = (index + 1) % FARM_TEAM_CARDS.length;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + FARM_TEAM_CARDS.length) % FARM_TEAM_CARDS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = FARM_TEAM_CARDS.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      setActiveTeamIndex(nextIndex);
      teamTabRefs.current[nextIndex]?.focus();
    }
  }

  function closeMobileMenu(restoreFocus = false) {
    setMenuOpen(false);
    if (restoreFocus) {
      menuTriggerRef.current?.focus();
    }
  }

  function openSignInModal() {
    setLegalModalTab(null);
    setReturnToLoginAfterLegal(false);
    setLoginModalOpen(true);
  }

  function openLegalModal(tab, fromSignIn = false) {
    setLoginModalOpen(false);
    setReturnToLoginAfterLegal(fromSignIn);
    setLegalModalTab(tab);
  }

  const headerCtaLabel = user ? t('landing.openDashboard') : t('landing.signIn');
  const activeBehavior = BEHAVIOR_SPECS[activeBehaviorIndex] || BEHAVIOR_SPECS[0];
  const activeTeamCard = FARM_TEAM_CARDS[activeTeamIndex] || FARM_TEAM_CARDS[0];

  return (
    <div className="min-h-dvh overflow-x-clip bg-ivory text-charcoal">
      <a href="#landing-main" className="skip-link visually-hidden">
        Skip to main content
      </a>

      {/* 1. Refined Floating Editorial Navigation Bar */}
      <header className="sticky top-0 z-30 px-3 pt-3 sm:px-6 sm:pt-4 lg:px-10">
        <div className="cs-glass-nav mx-auto flex max-w-[1380px] items-center justify-between gap-3 rounded-full px-3.5 py-2 sm:gap-6 sm:px-6 sm:py-2.5 lg:px-7">
          <Link
            to="/"
            className="inline-flex min-w-0 items-center gap-2.5 rounded-full py-0.5 pr-1 text-charcoal sm:gap-3 sm:pr-2"
          >
            <BrandMark size="md" priority decorative />
            <BrandWordmark className="text-xl sm:text-[1.4rem]" />
          </Link>

          {/* Desktop Navigation */}
          <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
            <div className="flex items-center gap-1 lg:gap-2">
              <a
                href="#how-it-works"
                className="rounded-full px-4 py-2 text-[15px] font-medium text-muted hover:bg-cream hover:text-charcoal"
              >
                {t('landing.navHow')}
              </a>
              <a
                href="#what-it-flags"
                className="rounded-full px-4 py-2 text-[15px] font-medium text-muted hover:bg-cream hover:text-charcoal"
              >
                {t('landing.navFlags')}
              </a>
              <a
                href="#for-farm-teams"
                className="rounded-full px-4 py-2 text-[15px] font-medium text-muted hover:bg-cream hover:text-charcoal"
              >
                {t('landing.navTeams')}
              </a>
            </div>

            <span className="hidden h-5 w-px bg-rule lg:inline-block" aria-hidden="true" />

            {user ? (
              <Link
                to="/dashboard"
                className="cs-btn-primary cs-press min-h-[44px] px-5 py-2.5 text-sm"
              >
                <span>{headerCtaLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={openSignInModal}
                className="cs-btn-primary cs-press min-h-[44px] px-5 py-2.5 text-sm"
              >
                <span>{headerCtaLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </nav>

          {/* Mobile Menu Trigger */}
          <button
            ref={menuTriggerRef}
            type="button"
            aria-expanded={menuOpen}
            aria-controls="landing-mobile-menu"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="cs-btn-secondary px-3.5 py-2 text-sm md:hidden"
          >
            {menuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
            <span>Menu</span>
          </button>
        </div>

        {/* Mobile Menu Dialog (focus trapped, Esc to close; single toggle in navbar above) */}
        {menuOpen && (
          <div
            ref={mobileMenuRef}
            id="landing-mobile-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile menu"
            className="mx-auto mt-2 max-w-[1380px] rounded-[20px] border border-rule bg-card p-4 shadow-popover md:hidden"
          >
            <nav aria-label="Mobile primary">
              <ul className="space-y-1">
                <li>
                  <a
                    href="#how-it-works"
                    onClick={() => closeMobileMenu(false)}
                    className="flex w-full rounded-[12px] px-3 py-2.5 text-base font-semibold text-charcoal hover:bg-ivory"
                  >
                    {t('landing.navHow')}
                  </a>
                </li>
                <li>
                  <a
                    href="#what-it-flags"
                    onClick={() => closeMobileMenu(false)}
                    className="flex w-full rounded-[12px] px-3 py-2.5 text-base font-semibold text-charcoal hover:bg-ivory"
                  >
                    {t('landing.navFlags')}
                  </a>
                </li>
                <li>
                  <a
                    href="#for-farm-teams"
                    onClick={() => closeMobileMenu(false)}
                    className="flex w-full rounded-[12px] px-3 py-2.5 text-base font-semibold text-charcoal hover:bg-ivory"
                  >
                    {t('landing.navTeams')}
                  </a>
                </li>
                <li className="pt-3">
                  {user ? (
                    <Link
                      to="/dashboard"
                      onClick={() => closeMobileMenu(false)}
                      className="cs-btn-primary cs-press flex min-h-[48px] w-full px-5 py-2.5 text-base"
                    >
                      {headerCtaLabel}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        closeMobileMenu(false);
                        openSignInModal();
                      }}
                      className="cs-btn-primary cs-press flex min-h-[48px] w-full px-5 py-2.5 text-base"
                    >
                      {headerCtaLabel}
                    </button>
                  )}
                </li>
              </ul>
            </nav>
          </div>
        )}
      </header>

      <main id="landing-main">
        {/* 2. Warm Editorial Hero Section + Interactive Farmer Pen Mockup */}
        <section className="cs-hero-surface">
          <div className="mx-auto grid max-w-[1380px] grid-cols-1 items-start gap-8 px-4 pb-16 pt-6 sm:gap-10 sm:px-6 sm:pb-24 sm:pt-14 lg:min-h-[760px] lg:grid-cols-[minmax(0,0.96fr)_minmax(0,1.18fr)] lg:gap-14 lg:px-10 lg:pb-28 lg:pt-16 xl:gap-16">
            {/* Left Editorial Column (optically centered against the Live preview without shifting on tab changes) */}
            <div className="min-w-0 space-y-5 sm:space-y-7 lg:pt-20 xl:pt-24">
              <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-forest">
                <span className="h-px w-6 bg-forest" aria-hidden="true" />
                <span>{t('landing.heroEyebrow')}</span>
              </p>

              <h1 className="font-display text-[2.25rem] font-extrabold leading-[1.06] tracking-tight text-charcoal sm:text-5xl lg:text-[3.45rem] xl:text-[4.15rem]">
                <span className="block">{t('landing.heroHeadlineLead')}</span>
                <span className="block text-forest">{t('landing.heroHeadlineAccent')}</span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg xl:text-[1.15rem]">
                {t('landing.heroLede')}
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:gap-3.5">
                {user ? (
                  <Link
                    to="/dashboard"
                    className="cs-btn-primary cs-press min-h-[50px] px-7 py-3 text-base shadow-card"
                  >
                    <span>{t('landing.openDashboard')}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={openSignInModal}
                    className="cs-btn-primary cs-press min-h-[50px] px-7 py-3 text-base shadow-card"
                  >
                    <span>{t('landing.signIn')}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <a
                  href="#how-it-works"
                  className="cs-btn-secondary cs-press min-h-[50px] px-7 py-3 text-base"
                >
                  {t('landing.seeHowItWorks')}
                </a>
                {canInstall && (
                  <button
                    type="button"
                    aria-disabled={installing || undefined}
                    onClick={promptInstall}
                    className="cs-btn-secondary cs-press min-h-[50px] px-5 py-3 text-sm"
                  >
                    <Download className="h-4 w-4 text-forest" aria-hidden="true" />
                    <span>Install app</span>
                  </button>
                )}
              </div>

              {installStatus && (
                <p role="status" className="text-xs font-semibold text-forest">
                  {installStatus}
                </p>
              )}

              {/* Three Open Supporting Facts (Clean 3-across row on phone & desktop) */}
              <dl className="grid grid-cols-3 gap-3 border-t border-rule pt-5 sm:gap-8 sm:pt-7">
                {HERO_STAT_TILES.map((tile) => (
                  <div key={tile.label} className="min-w-0">
                    <dt className="text-[11px] font-medium leading-snug text-muted sm:text-xs">
                      {tile.label}
                    </dt>
                    <dd className="mt-1 font-mono text-lg font-semibold tracking-tight text-charcoal sm:mt-1.5 sm:text-2xl xl:text-[1.65rem]">
                      {tile.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Right Column: Interactive Pen Visualization & Monitoring Preview */}
            <div className="min-w-0 w-full">
              <LandingPreviewWindow />
            </div>
          </div>
        </section>

        {/* 3. How CluckSense Works: NEMA-Inspired Interactive Connected 4-Step Timeline (Warm Cream Band) */}
        <section id="how-it-works" className="border-y border-rule bg-cream py-20 sm:py-24 lg:py-28">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-10">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl space-y-2.5">
                <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-forest">
                  <span className="h-px w-6 bg-forest" aria-hidden="true" />
                  <span>01 // HOW CLUCKSENSE WORKS</span>
                </p>
                <h2 className="font-display text-3xl font-extrabold tracking-tight text-charcoal sm:text-4xl lg:text-[2.85rem] lg:leading-[1.06]">
                  How it works.
                </h2>
              </div>
              <p className="max-w-md text-base leading-relaxed text-muted">
                Four clear steps from live pen camera feeds to calm, informed physical inspection. Click any step to explore.
              </p>
            </div>

            {/* Interactive Connected Workflow Frame */}
            <div className="mt-10 rounded-[28px] border border-rule bg-ivory p-5 shadow-card sm:p-8 lg:p-12">
              {/* Connected Timeline Nodes: single sleek 4-step horizontal row on both phone & desktop */}
              <div className="relative pb-4 pt-1 sm:pb-6 sm:pt-2">
                {/* Mobile crisp horizontal progress connector behind the 4 circles */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-[28px] h-0.5 bg-ruleStrong md:hidden"
                >
                  <div
                    className="h-full bg-forest transition-all duration-200"
                    style={{ width: `${(storyStepIndex / (STORYBOARD_STEPS.length - 1)) * 100}%` }}
                  />
                </div>

                {/* Graceful organic connecting thread behind nodes (md+) */}
                <svg
                  viewBox="0 0 1000 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-10 top-6 hidden h-20 w-[calc(100%-5rem)] md:block"
                >
                  <path
                    d="M 40 50 C 180 92, 260 8, 360 50 C 460 92, 540 8, 640 50 C 740 92, 820 8, 960 50"
                    fill="none"
                    stroke={tokens.colors.ruleStrong}
                    strokeWidth="2"
                    strokeDasharray="6 6"
                  />
                  <path
                    d={
                      storyStepIndex === 0
                        ? 'M 40 50 L 40 50'
                        : storyStepIndex === 1
                          ? 'M 40 50 C 180 92, 260 8, 360 50'
                          : storyStepIndex === 2
                            ? 'M 40 50 C 180 92, 260 8, 360 50 C 460 92, 540 8, 640 50'
                            : 'M 40 50 C 180 92, 260 8, 360 50 C 460 92, 540 8, 640 50 C 740 92, 820 8, 960 50'
                    }
                    fill="none"
                    stroke={tokens.colors.forest}
                    strokeWidth="2.75"
                    strokeLinecap="round"
                  />
                </svg>

                <div
                  role="tablist"
                  aria-label="How CluckSense works steps"
                  className="relative z-10 grid grid-cols-4 gap-1.5 sm:gap-3 md:gap-6"
                >
                  {STORYBOARD_STEPS.map((step, idx) => {
                    const selected = storyStepIndex === idx;
                    const tabId = `${storyUid}-step-tab-${step.id}`;
                    return (
                      <button
                        key={step.id}
                        ref={(el) => {
                          storyTabRefs.current[idx] = el;
                        }}
                        id={tabId}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => setStoryStepIndex(idx)}
                        onKeyDown={(e) => handleStoryTabKeyDown(e, idx)}
                        className="group flex flex-col items-center gap-1.5 rounded-[14px] px-1 py-1.5 text-center focus-visible:outline-2 sm:gap-2.5 sm:rounded-[16px] sm:p-2"
                      >
                        <span
                          aria-selected={selected}
                          className={`cs-flow-node flex h-11 w-11 items-center justify-center rounded-full font-mono text-xs font-bold sm:h-14 sm:w-14 sm:text-sm md:h-16 md:w-16 md:text-base ${
                            selected ? 'bg-forest text-card border-forest shadow-floating' : ''
                          }`}
                        >
                          {step.number}
                        </span>
                        <div className="min-w-0">
                          <span
                            className={`block font-display text-xs font-bold sm:text-sm md:text-base ${
                              selected ? 'text-forest' : 'text-charcoal'
                            }`}
                          >
                            <span className="sr-only">{step.number} </span>
                            {step.shortTitle}
                          </span>
                          <span className="mt-0.5 hidden text-xs text-muted md:block">
                            {step.summary}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Step Interactive Demonstration */}
              <div className="mt-4 border-t border-rule pt-8">
                {STORYBOARD_STEPS.map((step, idx) => {
                  const isActive = storyStepIndex === idx;
                  const isLastStep = idx === STORYBOARD_STEPS.length - 1;
                  const nextIndex = (idx + 1) % STORYBOARD_STEPS.length;
                  const nextStep = STORYBOARD_STEPS[nextIndex];
                  return (
                    <div
                      key={step.id}
                      ref={(el) => {
                        storyPanelRefs.current[idx] = el;
                      }}
                      role="tabpanel"
                      aria-labelledby={`${storyUid}-step-tab-${step.id}`}
                      tabIndex={isActive ? 0 : undefined}
                      hidden={!isActive ? 'until-found' : undefined}
                      className="cs-tab-panel"
                    >
                      <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
                        <div className="space-y-4 lg:col-span-5">
                          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-forest">
                            {step.stepLabel} · {step.shortTitle.toUpperCase()}
                          </p>
                          <h3 className="font-display text-2xl font-bold leading-tight text-charcoal sm:text-3xl">
                            {step.heading}
                          </h3>
                          <div className="space-y-3 text-base leading-relaxed text-muted">
                            <p>{step.sentences[0]}</p>
                            <p>{step.sentences[1]}</p>
                          </div>

                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={() => setStoryStepIndex(nextIndex)}
                              className="cs-press inline-flex min-h-[48px] items-center gap-2.5 rounded-full bg-charcoal px-6 py-2.5 text-sm font-semibold text-card hover:opacity-90"
                            >
                              {isLastStep ? (
                                <>
                                  <ArrowLeft className="h-4 w-4 text-sage" aria-hidden="true" />
                                  <span>Back to step 1</span>
                                </>
                              ) : (
                                <>
                                  <span>Next step: {nextStep.tabLabel}</span>
                                  <ArrowRight className="h-4 w-4 text-sage" aria-hidden="true" />
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="lg:col-span-7">
                          <WorkflowVisualStage type={step.diagramType} />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. What It Flags: Interactive Behavior Explorer (Inline accordion mockup on mobile, side-by-side on desktop) */}
        <section id="what-it-flags" className="bg-ivory py-16 sm:py-24 lg:py-28">
          <div className="mx-auto grid max-w-[1380px] grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-16 lg:px-10">
            {/* Interactive Hairline Selector (on mobile, mockup expands directly under the active item!) */}
            <div className="space-y-6 lg:col-span-5">
              <div className="space-y-2.5">
                <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-forest">
                  <span className="h-px w-6 bg-forest" aria-hidden="true" />
                  <span>02 // BEHAVIORAL INDICATORS</span>
                </p>
                <h2 className="font-display text-3xl font-extrabold tracking-tight text-charcoal sm:text-4xl lg:text-[2.85rem] lg:leading-[1.06]">
                  What it flags.
                </h2>
                <p className="text-base leading-relaxed text-muted">
                  Select any behavioral indicator below to see how CluckSense highlights birds for closer physical inspection, never as a medical diagnosis.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Behavioral warning indicators"
                className="divide-y divide-rule border-y border-rule"
              >
                {BEHAVIOR_SPECS.map((spec, idx) => {
                  const selected = activeBehaviorIndex === idx;
                  return (
                    <div key={spec.id}>
                      <button
                        id={`${behaviorUid}-tab-${spec.id}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setActiveBehaviorIndex(idx)}
                        className={`block w-full border-l-2 px-4 py-4 text-left sm:py-5 ${
                          selected
                            ? 'border-forest bg-cream'
                            : 'border-transparent hover:bg-cream/60'
                        }`}
                      >
                        <span className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                          {spec.monoLabel}
                        </span>
                        <span
                          className={`mt-1 block font-display text-lg font-bold sm:text-xl ${
                            selected ? 'text-forest' : 'text-charcoal'
                          }`}
                        >
                          {spec.title}
                        </span>
                        <span className="mt-1 block text-sm leading-relaxed text-muted">
                          {spec.description}
                        </span>
                      </button>

                      {/* Mobile Inline Mockup: appears right beneath the selected item's text */}
                      {!isDesktop && selected && (
                        <div className="bg-ivory py-4">
                          <BehaviorMockupPanel spec={spec} behaviorUid={behaviorUid} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className="text-sm font-medium text-muted">{UNCLASSIFIED_NOTE}</p>
            </div>

            {/* Desktop Side-by-Side Pen Visual Panel */}
            {isDesktop && (
              <div className="lg:col-span-7">
                <BehaviorMockupPanel spec={activeBehavior} behaviorUid={behaviorUid} />
              </div>
            )}
          </div>
        </section>

        {/* 5. For Farm Teams: Interactive Deep Organic Charcoal Section (Inline mockup under active item on mobile, side-by-side on desktop) */}
        <section id="for-farm-teams" className="cs-dark-slab py-16 text-card sm:py-24 lg:py-28">
          <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-10">
            {/* Section Editorial Header */}
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl space-y-2.5">
                <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-sage">
                  <span className="h-px w-6 bg-sage" aria-hidden="true" />
                  <span>03 // DAILY FARM OPERATIONS</span>
                </p>
                <h2 className="font-display text-3xl font-extrabold tracking-tight text-card sm:text-4xl lg:text-[2.85rem] lg:leading-[1.06]">
                  Built for farm teams.
                </h2>
              </div>
              <p className="max-w-md text-base leading-relaxed text-inkMuted">
                Beautiful enough to feel dependable. Simple enough to check on a phone inside a busy poultry house. Select any item to preview how it works.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 items-center gap-10 lg:mt-12 lg:grid-cols-12 lg:gap-14">
              {/* Desktop Left Spacious Mockup Stage */}
              {isDesktop && (
                <div className="lg:col-span-7">
                  <FarmTeamMockupPanel card={activeTeamCard} teamUid={teamUid} />
                </div>
              )}

              {/* Clickable Numbered Rows (on mobile, mockup opens directly under whichever item is tapped!) */}
              <div
                role="tablist"
                aria-orientation="vertical"
                aria-label="Daily farm operation features"
                className="divide-y divide-inkRule border-y border-inkRule lg:col-span-5"
              >
                {FARM_TEAM_CARDS.map((card, idx) => {
                  const selected = activeTeamIndex === idx;
                  return (
                    <div key={card.id}>
                      <button
                        ref={(el) => {
                          teamTabRefs.current[idx] = el;
                        }}
                        id={`${teamUid}-tab-${card.id}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => setActiveTeamIndex(idx)}
                        onKeyDown={(e) => handleTeamTabKeyDown(e, idx)}
                        className={`grid w-full grid-cols-[2.25rem_1fr] items-start gap-3.5 border-l-2 px-4 py-5 text-left sm:gap-5 sm:px-5 sm:py-7 ${
                          selected
                            ? 'border-warning bg-inkGridLine'
                            : 'border-transparent hover:bg-inkGridLine'
                        }`}
                      >
                        <span
                          className={`pt-1 font-mono text-sm font-semibold ${
                            selected ? 'text-warning' : 'text-sage'
                          }`}
                        >
                          {card.stepNum}
                        </span>

                        <div className="space-y-1.5 sm:space-y-2">
                          <span className="block font-display text-lg font-bold text-card sm:text-2xl">
                            {card.title}
                          </span>
                          <span className="block text-sm leading-relaxed text-inkMuted sm:text-base">
                            {card.body}
                          </span>
                        </div>
                      </button>

                      {/* Mobile Inline Mockup: appears directly beneath the active item's text */}
                      {!isDesktop && selected && (
                        <div className="py-5">
                          <FarmTeamMockupPanel card={card} teamUid={teamUid} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Editorial Multi-Column Footer (2-column link groups on mobile so it stays crisp and compact) */}
      <footer className="border-t border-rule bg-ivory">
        <div className="mx-auto max-w-[1380px] px-4 py-12 sm:px-6 sm:py-14 lg:px-10">
          <div className="grid grid-cols-1 gap-8 pb-8 md:grid-cols-12 md:gap-10 md:pb-10">
            {/* Brand & Purpose */}
            <div className="space-y-3 md:col-span-6">
              <div className="flex items-center gap-3">
                <BrandMark size="md" lazy decorative />
                <BrandWordmark className="text-xl" />
              </div>
              <p className="max-w-md text-sm leading-relaxed text-muted">
                Camera-based behavioral warning indicators helping broiler farm teams notice
                unusual flock activity sooner and focus physical pen checks where they matter most.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-6 md:col-span-6">
              {/* Explore Links */}
              <div className="space-y-3">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-charcoal">
                  Platform
                </p>
                <ul className="space-y-1.5 text-sm">
                  <li>
                    <a href="#how-it-works" className="inline-flex py-1 font-medium text-muted hover:text-forest">
                      {t('landing.navHow')}
                    </a>
                  </li>
                  <li>
                    <a href="#what-it-flags" className="inline-flex py-1 font-medium text-muted hover:text-forest">
                      {t('landing.navFlags')}
                    </a>
                  </li>
                  <li>
                    <a href="#for-farm-teams" className="inline-flex py-1 font-medium text-muted hover:text-forest">
                      {t('landing.navTeams')}
                    </a>
                  </li>
                  <li>
                    {user ? (
                      <Link
                        to="/dashboard"
                        className="inline-flex py-1 font-medium text-muted hover:text-forest"
                      >
                        {t('landing.openDashboard')}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={openSignInModal}
                        className="min-h-0 min-w-0 inline-flex py-1 font-medium text-muted hover:text-forest"
                      >
                        {t('landing.signIn')}
                      </button>
                    )}
                  </li>
                </ul>
              </div>

              {/* Policies & Terms (Open LegalModal directly in place) */}
              <div className="space-y-3">
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-charcoal">
                  Policies &amp; Terms
                </p>
                <ul className="space-y-1.5 text-sm">
                  <li>
                    <button
                      type="button"
                      onClick={() => openLegalModal('terms', false)}
                      className="min-h-0 min-w-0 inline-flex py-1 font-medium text-muted hover:text-forest"
                    >
                      Terms of Service
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => openLegalModal('privacy', false)}
                      className="min-h-0 min-w-0 inline-flex py-1 font-medium text-muted hover:text-forest"
                    >
                      Privacy Policy
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => openLegalModal('collection', false)}
                      className="min-h-0 min-w-0 inline-flex py-1 font-medium text-muted hover:text-forest"
                    >
                      Notice at Collection
                    </button>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-rule pt-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
            <p>CluckSense · Broiler Behavioral Monitoring Platform</p>
            <p className="font-medium text-charcoal">{t('landing.disclaimer')}</p>
          </div>
        </div>
      </footer>

      {/* Native <dialog> Modals for Sign-In and Legal Policies */}
      <LoginModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onOpenLegal={(tab) => openLegalModal(tab, true)}
      />

      <LegalModal
        open={Boolean(legalModalTab)}
        activeTab={legalModalTab || 'terms'}
        onTabChange={setLegalModalTab}
        onClose={() => {
          setLegalModalTab(null);
          setReturnToLoginAfterLegal(false);
        }}
        onBackToSignIn={
          returnToLoginAfterLegal
            ? () => {
                setLegalModalTab(null);
                setReturnToLoginAfterLegal(false);
                setLoginModalOpen(true);
              }
            : null
        }
      />
    </div>
  );
}

export default LandingPage;
