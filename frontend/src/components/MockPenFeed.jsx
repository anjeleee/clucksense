import React, { useEffect, useRef, useState } from 'react';
import { apiRequest, withFarmQuery } from '../lib/api.js';
import { useFarmSocketEvent, useSocket } from '../context/SocketContext.jsx';
import { BEHAVIOR_INFO, BEHAVIOR_TYPES } from '../constants/domain.js';
import { tokens } from '../theme/tokens.js';

/**
 * Temporary development preview switch.
 * Set to `false` (or remove `<MockPenFeed />` from LiveMonitoringPage.jsx) once live CCTV cameras are online.
 */
export const ENABLE_MOCK_PEN_PREVIEW = true;

// Initial flock cluster near the center of the top-down pen floor (0..1000 x 0..560 SVG coordinates)
const BASE_FLOCK = [
  { id: 'B-102', x: 486, y: 170 },
  { id: 'B-103', x: 534, y: 186 },
  { id: 'B-104', x: 504, y: 226 },
  { id: 'B-105', x: 496, y: 238 },
  { id: 'B-106', x: 528, y: 256 },
  { id: 'B-107', x: 564, y: 244 },
  { id: 'B-108', x: 568, y: 254 },
  { id: 'B-109', x: 454, y: 260 },
  { id: 'B-110', x: 462, y: 302 },
  { id: 'B-111', x: 468, y: 320 },
  { id: 'B-112', x: 506, y: 322 },
  { id: 'B-113', x: 526, y: 296 },
  { id: 'B-114', x: 544, y: 308 },
  { id: 'B-115', x: 569, y: 288 },
  { id: 'B-116', x: 610, y: 298 },
  { id: 'B-117', x: 511, y: 340 },
  { id: 'B-118', x: 495, y: 368 }
];

const SIMULATION_BUTTONS = [
  { id: 'normal', label: 'Normal', dotClass: 'bg-brandBright' },
  { id: 'isolation', label: 'Isolation', dotClass: BEHAVIOR_INFO.isolation.dotClass },
  {
    id: 'prolonged_inactivity',
    label: 'Inactivity',
    dotClass: BEHAVIOR_INFO.prolonged_inactivity.dotClass
  },
  { id: 'erratic_movement', label: 'Erratic', dotClass: BEHAVIOR_INFO.erratic_movement.dotClass },
  { id: 'unclassified', label: 'Unclassified', dotClass: BEHAVIOR_INFO.unclassified.dotClass }
];

/**
 * Interactive top-down simulated broiler pen tracker shown only while no physical CCTV
 * camera stream is connected. Clicking any anomaly trigger moves tracked bird B-101,
 * updates its distinct bounding color, and dispatches a live notification toast + chime.
 */
export function MockPenFeed({
  cameraId = 'mock-cam',
  cameraName = 'Pen Camera',
  locationLabel = 'Grower House',
  farmId = null,
  chickenCount = null,
  isFullscreen = false,
  onAlertCreated,
  onSwitchToRealStream
}) {
  const { socket, connected } = useSocket();
  const [simMode, setSimMode] = useState('normal');
  const [tick, setTick] = useState(0);
  const [trail, setTrail] = useState([{ x: 526, y: 236 }]);
  const [sendingAlert, setSendingAlert] = useState(false);
  const prefersReducedMotionRef = useRef(false);

  // Sync mock pen visual state when an alert arrives on this farm (real or simulated)
  useFarmSocketEvent('alert:new', ({ alert }) => {
    if (!alert || (farmId && alert.farmId !== farmId)) return;
    if (BEHAVIOR_TYPES.includes(alert.behaviorType)) {
      setSimMode(alert.behaviorType);
    }
  });

  useFarmSocketEvent('alert:demo', ({ alert }) => {
    if (!alert || (farmId && alert.farmId !== farmId)) return;
    if (BEHAVIOR_TYPES.includes(alert.behaviorType)) {
      setSimMode(alert.behaviorType);
    }
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      prefersReducedMotionRef.current = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches;
    }
  }, []);

  useEffect(() => {
    if (prefersReducedMotionRef.current) return undefined;
    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 320);
    return () => clearInterval(interval);
  }, []);

  // Compute B-101 position dynamically based on the active simulated behavior
  const getTrackedPosition = (mode, step) => {
    if (mode === 'isolation') {
      const drift = Math.min(1, step * 0.08);
      return {
        x: 780 + Math.sin(step * 0.35) * 14 * (0.4 + drift * 0.6),
        y: 236 + Math.cos(step * 0.25) * 12
      };
    }
    if (mode === 'prolonged_inactivity') {
      return {
        x: 332 + Math.sin(step * 0.15) * 1.5,
        y: 372 + Math.cos(step * 0.15) * 1.5
      };
    }
    if (mode === 'erratic_movement') {
      return {
        x: 540 + Math.sin(step * 1.7) * 128,
        y: 265 + Math.cos(step * 2.3) * 88
      };
    }
    if (mode === 'unclassified') {
      return {
        x: 710 + Math.cos(step * 0.8) * 34,
        y: 356 + Math.sin(step * 0.9) * 28
      };
    }
    return {
      x: 526 + Math.sin(step * 0.28) * 10,
      y: 236 + Math.cos(step * 0.24) * 8
    };
  };

  const tracked = getTrackedPosition(simMode, tick);

  useEffect(() => {
    setTrail((prev) => [...prev.slice(-14), tracked]);
  }, [tick, simMode]);

  async function triggerBehavior(nextMode) {
    setSimMode(nextMode);
    const pos = getTrackedPosition(nextMode, tick + 1);
    setTrail([pos]);

    if (nextMode !== 'normal' && typeof window !== 'undefined') {
      const info = BEHAVIOR_INFO[nextMode] || BEHAVIOR_INFO.unclassified;
      const demoPayload = {
        farmId: farmId || 'demo-farm',
        cameraId,
        cameraName,
        locationLabel,
        trackId: 101,
        behaviorType: nextMode,
        lastKnownX: Number((pos.x / 1000).toFixed(2)),
        lastKnownY: Number((pos.y / 560).toFixed(2)),
        chickenCount: chickenCount ?? BASE_FLOCK.length + 1
      };

      // Persist a real alert row via POST /api/alerts/simulate so it appears in Alerts,
      // Live Alert Feed, Active Alerts count, History charts, AND broadcasts `alert:new`
      // to ALL logged-in devices in this farm room!
      if (farmId && cameraId && cameraId !== 'mock-cam') {
        setSendingAlert(true);
        try {
          const res = await apiRequest(withFarmQuery('/api/alerts/simulate', farmId), {
            method: 'POST',
            body: {
              cameraId,
              behaviorType: nextMode,
              trackId: 101,
              lastKnownX: demoPayload.lastKnownX,
              lastKnownY: demoPayload.lastKnownY,
              chickenCount: demoPayload.chickenCount
            }
          });
          if (res?.alert) {
            onAlertCreated?.(res.alert);
            // If Socket.IO isn't connected on this device yet, still surface the local toast
            if (!socket || !connected) {
              window.dispatchEvent(
                new CustomEvent('clucksense:mock-alert', {
                  detail: { alert: res.alert }
                })
              );
            }
            return;
          }
        } catch {
          // Fall through to Socket.IO / local fallback if offline or API mocked without /simulate
        } finally {
          setSendingAlert(false);
        }
      }

      if (socket && connected && farmId) {
        socket.emit('demo:trigger-alert', demoPayload);
        return;
      }

      // Local fallback when offline or running isolated UI tests
      const demoAlert = {
        ...demoPayload,
        id: `demo-${nextMode}-${Date.now()}`,
        behaviorLabel: info.label,
        detectedAt: new Date().toISOString(),
        checkStatus: 'new',
        isMockDemo: true
      };

      window.dispatchEvent(
        new CustomEvent('clucksense:mock-alert', {
          detail: { alert: demoAlert }
        })
      );
    }
  }

  const activeInfo = simMode !== 'normal' ? BEHAVIOR_INFO[simMode] : null;
  const activeColor = activeInfo ? activeInfo.boxStroke : tokens.colors.brandBright;
  const activeFill = activeInfo ? activeInfo.boxFill : tokens.colors.boxGreenFill;
  const trailPoints = trail.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="flex h-full w-full flex-col bg-charcoal text-card">
      {/* Dark Telemetry Top-Down Pen Floor Canvas (matches clean ByteTrack pen view) */}
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <svg
          viewBox="0 0 1000 560"
          preserveAspectRatio={isFullscreen ? 'xMidYMid meet' : 'xMidYMid slice'}
          role="img"
          aria-label={`Interactive mock broiler pen showing tracked bird B-101 in ${
            activeInfo ? activeInfo.possibleLabel : 'normal flock'
          } state`}
          className="block h-full w-full"
        >
          {/* Subtle Telemetry Grid */}
          {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((gx) => (
            <line
              key={`vx-${gx}`}
              x1={gx}
              y1="26"
              x2={gx}
              y2="534"
              stroke={tokens.colors.inkGridLine}
              strokeWidth="1"
            />
          ))}
          {[112, 224, 336, 448].map((gy) => (
            <line
              key={`hy-${gy}`}
              x1="32"
              y1={gy}
              x2="968"
              y2={gy}
              stroke={tokens.colors.inkGridLine}
              strokeWidth="1"
            />
          ))}

          {/* Pen Boundary Dashed Frame */}
          <rect
            x="32"
            y="26"
            width="936"
            height="508"
            rx="12"
            fill="none"
            stroke={tokens.colors.inkRule}
            strokeWidth="1.2"
            strokeDasharray="6 6"
          />

          {/* Top Bar: Hopper Feeder Line A - North */}
          <rect
            x="68"
            y="48"
            width="864"
            height="24"
            rx="6"
            fill={tokens.colors.inkGridLine}
            stroke={tokens.colors.inkRule}
            strokeWidth="1"
          />
          <text
            x="84"
            y="64"
            fill={tokens.colors.inkMuted}
            fontSize="12"
            fontWeight="600"
            fontFamily="IBM Plex Mono, monospace"
            letterSpacing="1"
          >
            HOPPER FEEDER LINE A · NORTH
          </text>

          {/* Bottom Bar: Nipple Drinker Water Line B - South */}
          <rect
            x="68"
            y="488"
            width="864"
            height="24"
            rx="6"
            fill={tokens.colors.darkSageGlow}
            stroke={tokens.colors.inkRule}
            strokeWidth="1"
          />
          <text
            x="84"
            y="504"
            fill={tokens.colors.sage}
            fontSize="12"
            fontWeight="600"
            fontFamily="IBM Plex Mono, monospace"
            letterSpacing="1"
          >
            NIPPLE DRINKER WATER LINE B · SOUTH
          </text>

          {/* Normal Flock Birds (Gentle Natural Drift) */}
          {BASE_FLOCK.map((bird, idx) => {
            const bx = bird.x + Math.sin(tick * 0.16 + idx * 1.3) * 5;
            const by = bird.y + Math.cos(tick * 0.14 + idx * 0.9) * 4;
            return (
              <circle
                key={bird.id}
                cx={bx}
                cy={by}
                r="8"
                fill={tokens.colors.subtle}
                fillOpacity="0.62"
                stroke={tokens.colors.inkMuted}
                strokeOpacity="0.65"
                strokeWidth="1.4"
              />
            );
          })}

          {/* Tracked Bird B-101 Trail */}
          {trail.length > 1 && (
            <polyline
              points={trailPoints}
              fill="none"
              stroke={activeColor}
              strokeOpacity="0.7"
              strokeWidth={simMode === 'erratic_movement' ? '3' : '2'}
              strokeDasharray={simMode === 'normal' ? '4 4' : undefined}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Flagged Bounding Ring / Box for Active Anomaly */}
          {simMode !== 'normal' && (
            <rect
              x={tracked.x - 28}
              y={tracked.y - 28}
              width="56"
              height="56"
              rx="12"
              fill={activeFill}
              stroke={activeColor}
              strokeWidth="2.5"
              strokeDasharray="6 4"
            />
          )}

          {/* Tracked Bird B-101 Marker */}
          <circle
            cx={tracked.x}
            cy={tracked.y}
            r="11.5"
            fill={activeColor}
            stroke={tokens.colors.card}
            strokeWidth="2.6"
          />

          {/* B-101 Tag */}
          <text
            x={tracked.x}
            y={tracked.y - (simMode !== 'normal' ? 36 : 18)}
            textAnchor="middle"
            fill={tokens.colors.card}
            fontSize="14"
            fontWeight="700"
            fontFamily="IBM Plex Mono, monospace"
          >
            {activeInfo ? `B-101 · ${activeInfo.label.toUpperCase()}` : 'B-101'}
          </text>
        </svg>

        {/* Top-Right Compact Mock Pen Tag */}
        <div className="pointer-events-none absolute right-3 top-3 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-inkRule bg-charcoal px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-sage">
            <span className="cs-live-pulse h-1.5 w-1.5 rounded-full bg-brandBright" aria-hidden="true" />
            <span>Mock pen preview</span>
          </span>
        </div>
      </div>

      {/* Interactive Trigger Controls Bar (Click to simulate alert + live toast/sound notification!) */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-t border-inkRule bg-charcoal ${
          isFullscreen ? 'cs-fs-bar py-1.5' : 'px-3 py-2.5 sm:px-4'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-inkMuted">
            Test alert:
          </span>
          {SIMULATION_BUTTONS.map((btn) => {
            const active = simMode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                disabled={sendingAlert && btn.id !== 'normal'}
                aria-pressed={active}
                onClick={() => triggerBehavior(btn.id)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold disabled:opacity-60 ${
                  active
                    ? 'border-card bg-card text-charcoal'
                    : 'border-inkRule bg-inkGridLine text-card hover:border-sage'
                }`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${btn.dotClass}`} aria-hidden="true" />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px] text-inkMuted">
          <span className="hidden sm:inline">Mock Pen · ByteTrack Preview</span>
          {onSwitchToRealStream && (
            <button
              type="button"
              onClick={onSwitchToRealStream}
              className="inline-flex min-h-[32px] items-center rounded-full border border-inkRule px-2.5 py-1 text-[10px] font-semibold text-sage hover:border-sage"
            >
              Real stream status
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
