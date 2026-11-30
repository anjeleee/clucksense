import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Maximize2, Minimize2 } from 'lucide-react';
import { apiRequest, resolveMjpegStreamUrl, withFarmQuery } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useFarmSocketEvent } from '../context/SocketContext.jsx';
import { BehaviorBadge } from '../components/BehaviorBadge.jsx';
import { WarningBanner } from '../components/WarningBanner.jsx';
import { StreamStatusPill } from '../components/LiveMonitoringPreview.jsx';
import { CheckStatusBadge, InteractivePenMap } from '../components/FlaggedChickenCard.jsx';
import { ENABLE_MOCK_PEN_PREVIEW, MockPenFeed } from '../components/MockPenFeed.jsx';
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
  POSSIBLE_ANOMALY_TEXT
} from '../constants/domain.js';
import { formatManilaDateTime, formatManilaShort } from '../utils/manilaTime.js';
import { t } from '../i18n/index.js';

const RETRY_INTERVAL_SECONDS = 5;

function readViewportSize() {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720 };
  }
  return {
    width: window.innerWidth || 0,
    height: window.innerHeight || 0
  };
}

function isMobileTouchViewport() {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  const minDim = Math.min(window.innerWidth || 0, window.innerHeight || 0);
  return Boolean(coarsePointer || (minDim > 0 && minDim <= 768));
}

function unlockScreenOrientation() {
  try {
    if (typeof window !== 'undefined' && typeof window.screen?.orientation?.unlock === 'function') {
      window.screen.orientation.unlock();
    }
  } catch {
    // Ignore unsupported orientation unlock errors
  }
}

export function LiveMonitoringPage() {
  const { activeFarmId } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedCameraId = searchParams.get('camera') || '';

  usePageMetadata({
    title: 'Live Monitoring | CluckSense'
  });

  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [liveCount, setLiveCount] = useState({ chickenCount: null, timestamp: null });
  const [activeAlertCount, setActiveAlertCount] = useState(0);
  const [liveAlerts, setLiveAlerts] = useState([]);

  const [loadingPage, setLoadingPage] = useState(true);
  const [pageError, setPageError] = useState('');

  // MJPEG <img> stream state: 'loading' | 'live' | 'retrying'
  const [streamState, setStreamState] = useState('loading');
  const [streamUrl, setStreamUrl] = useState(null);
  const [retryAttempt, setRetryAttempt] = useState(0);
  const [secondsToRetry, setSecondsToRetry] = useState(RETRY_INTERVAL_SECONDS);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nativeLandscapeLocked, setNativeLandscapeLocked] = useState(false);
  const [viewportSize, setViewportSize] = useState(() => readViewportSize());
  const [showMockPen, setShowMockPen] = useState(ENABLE_MOCK_PEN_PREVIEW);
  const feedSectionRef = useRef(null);
  const selectedCamRef = useRef('');
  selectedCamRef.current = selectedCameraId;

  // Track viewport dimensions so portrait-locked mobile browsers (e.g. iOS Safari)
  // smoothly switch between rotated landscape fallback and native landscape.
  useEffect(() => {
    const syncViewport = () => setViewportSize(readViewportSize());
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    const orientationObj = window.screen?.orientation;
    orientationObj?.addEventListener?.('change', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      orientationObj?.removeEventListener?.('change', syncViewport);
    };
  }, []);

  // Keep fullscreen state synced with native browser Fullscreen API, orientation lock & Escape key
  useEffect(() => {
    const handleFsChange = () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;
      if (!fsEl) {
        setIsFullscreen(false);
        setNativeLandscapeLocked(false);
        unlockScreenOrientation();
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
        setNativeLandscapeLocked(false);
        unlockScreenOrientation();
      }
    };

    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen]);

  // Always release any orientation lock if the user navigates away while fullscreen is open
  useEffect(
    () => () => {
      unlockScreenOrientation();
    },
    []
  );

  const handleToggleFullscreen = useCallback(async () => {
    const el = feedSectionRef.current;
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;

    if (isFullscreen || fsEl) {
      setIsFullscreen(false);
      setNativeLandscapeLocked(false);
      unlockScreenOrientation();
      try {
        if (document.exitFullscreen && fsEl) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen && fsEl) {
          document.webkitExitFullscreen();
        }
      } catch {
        // Fallback overlay already closed via setIsFullscreen(false)
      }
      return;
    }

    setIsFullscreen(true);
    setViewportSize(readViewportSize());

    try {
      if (el?.requestFullscreen) {
        try {
          await el.requestFullscreen({ navigationUI: 'hide' });
        } catch {
          await el.requestFullscreen();
        }
      } else if (el?.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      }
    } catch {
      // Mobile Safari / embedded WebViews use the fixed full-viewport overlay cleanly
    }

    // Auto-rotate to landscape on phones (works natively in Android Chrome/Edge/Firefox & installed PWAs;
    // iOS Safari falls back cleanly to the CSS rotated landscape stage when held in portrait)
    if (isMobileTouchViewport() && typeof window.screen?.orientation?.lock === 'function') {
      try {
        await window.screen.orientation.lock('landscape');
        setNativeLandscapeLocked(true);
      } catch {
        setNativeLandscapeLocked(false);
      }
    }
  }, [isFullscreen]);

  const isPortraitViewport = viewportSize.height > viewportSize.width;
  const useSimulatedLandscape =
    isFullscreen && !nativeLandscapeLocked && isMobileTouchViewport() && isPortraitViewport;

  const loadFarmMonitoringData = useCallback(async () => {
    if (!activeFarmId) {
      setCameras([]);
      setSelectedCameraId('');
      setLoadingPage(false);
      return;
    }

    setLoadingPage(true);
    setPageError('');
    try {
      const [camsRes, alertsRes] = await Promise.all([
        apiRequest(withFarmQuery('/api/cameras', activeFarmId)),
        apiRequest(withFarmQuery('/api/alerts?page=1&limit=10', activeFarmId))
      ]);

      const activeCams = (camsRes.cameras || []).filter((c) => c.active);
      setCameras(activeCams);

      const allAlerts = alertsRes.alerts || [];
      setLiveAlerts(allAlerts);
      setActiveAlertCount(
        alertsRes.uncheckedTotal ??
          allAlerts.filter((item) => (item.checkStatus || 'new') !== 'checked').length
      );

      setSelectedCameraId((prev) => {
        if (requestedCameraId && activeCams.some((c) => c.id === requestedCameraId)) {
          return requestedCameraId;
        }
        if (prev && activeCams.some((c) => c.id === prev)) return prev;
        return activeCams[0]?.id || '';
      });
    } catch (err) {
      setPageError(err.message || 'Unable to load farm monitoring data.');
    } finally {
      setLoadingPage(false);
    }
  }, [activeFarmId, requestedCameraId]);

  useEffect(() => {
    loadFarmMonitoringData();
  }, [loadFarmMonitoringData]);

  // Sync camera switch if query parameter changes while mounted
  useEffect(() => {
    if (requestedCameraId && cameras.some((c) => c.id === requestedCameraId)) {
      setSelectedCameraId(requestedCameraId);
    }
  }, [requestedCameraId, cameras]);

  function handleSelectCamera(camId) {
    setSelectedCameraId(camId);
    if (searchParams.get('camera')) {
      setSearchParams(camId ? { camera: camId } : {}, { replace: true });
    }
  }

  // Fetch latest count for the selected camera via GET /api/live/count/:cameraId
  const loadCameraLiveCount = useCallback(
    async (camId) => {
      if (!camId || !activeFarmId) {
        setLiveCount({ chickenCount: null, timestamp: null });
        return;
      }
      try {
        const res = await apiRequest(
          withFarmQuery(`/api/live/count/${camId}`, activeFarmId)
        );
        setLiveCount({
          chickenCount: res.chickenCount,
          timestamp: res.timestamp
        });
      } catch {
        setLiveCount({ chickenCount: null, timestamp: null });
      }
    },
    [activeFarmId]
  );

  useEffect(() => {
    loadCameraLiveCount(selectedCameraId);
  }, [loadCameraLiveCount, selectedCameraId]);

  // Request a short-lived signed stream ticket from Express (after JWT + farm checks);
  // never load raw mjpeg_stream_url or rtsp:// directly in the browser.
  const prepareStreamUrl = useCallback(
    async (camId, attempt) => {
      if (!camId || !activeFarmId) {
        setStreamUrl(null);
        return;
      }

      setStreamState('loading');

      try {
        const ticketRes = await apiRequest(
          withFarmQuery(`/api/cameras/${camId}/stream-ticket`, activeFarmId),
          { method: 'POST' }
        );
        const proxiedUrl = resolveMjpegStreamUrl(camId, ticketRes?.streamPath);
        if (proxiedUrl) {
          setStreamUrl(`${proxiedUrl}&attempt=${attempt}&ts=${Date.now()}`);
        } else {
          setStreamState('retrying');
        }
      } catch {
        setStreamState('retrying');
      }
    },
    [activeFarmId]
  );

  useEffect(() => {
    setRetryAttempt(0);
    setSecondsToRetry(RETRY_INTERVAL_SECONDS);
    if (selectedCameraId) {
      prepareStreamUrl(selectedCameraId, 0);
    }
  }, [selectedCameraId, prepareStreamUrl]);

  // Automatic reconnect timer when MJPEG stream is unavailable
  useEffect(() => {
    if (streamState !== 'retrying' || !selectedCameraId) return undefined;

    setSecondsToRetry(RETRY_INTERVAL_SECONDS);
    const countdown = setInterval(() => {
      setSecondsToRetry((prev) => {
        if (prev <= 1) {
          setRetryAttempt((a) => {
            const next = a + 1;
            prepareStreamUrl(selectedCameraId, next);
            return next;
          });
          return RETRY_INTERVAL_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(countdown);
  }, [streamState, selectedCameraId, prepareStreamUrl]);

  // Real-time Socket.IO updates scoped strictly to this farm
  useFarmSocketEvent('counts:updated', ({ count }) => {
    if (!count || count.farmId !== activeFarmId) return;
    if (count.cameraId === selectedCamRef.current) {
      setLiveCount({
        chickenCount: count.chickenCount,
        timestamp: count.timestamp
      });
    }
  });

  const upsertIncomingAlert = useCallback(
    (alert) => {
      if (!alert || alert.farmId !== activeFarmId) return;
      setLiveAlerts((prev) => {
        const exists = prev.some((a) => a.id === alert.id);
        if (!exists && (alert.checkStatus || 'new') !== 'checked') {
          setActiveAlertCount((c) => c + 1);
        }
        return [alert, ...prev.filter((a) => a.id !== alert.id)].slice(0, 12);
      });
    },
    [activeFarmId]
  );

  useFarmSocketEvent('alert:new', ({ alert }) => {
    upsertIncomingAlert(alert);
  });

  useFarmSocketEvent('alert:updated', ({ alert }) => {
    if (!alert || alert.farmId !== activeFarmId) return;
    setLiveAlerts((prev) => {
      const existing = prev.find((a) => a.id === alert.id);
      if (existing) {
        const wasChecked = (existing.checkStatus || 'new') === 'checked';
        const isNowChecked = (alert.checkStatus || 'new') === 'checked';
        if (wasChecked !== isNowChecked) {
          setActiveAlertCount((c) => Math.max(0, c + (isNowChecked ? -1 : 1)));
        }
      }
      return prev.map((a) => (a.id === alert.id ? { ...a, ...alert } : a));
    });
  });

  const selectedCamera = cameras.find((c) => c.id === selectedCameraId) || null;
  const onlineCamerasCount = cameras.filter((c) => c.status === 'online').length;
  const cameraScopedAlerts = liveAlerts.filter((a) => a.cameraId === selectedCameraId);
  const penMapAlerts = cameraScopedAlerts.length > 0 ? cameraScopedAlerts : liveAlerts;
  const showingMockPen = ENABLE_MOCK_PEN_PREVIEW && showMockPen && streamState !== 'live';

  function handleManualRetry() {
    const next = retryAttempt + 1;
    setRetryAttempt(next);
    prepareStreamUrl(selectedCameraId, next);
  }

  if (loadingPage) {
    return <LoadingCard message="Loading live farm monitoring..." />;
  }

  if (pageError) {
    return <InlineNotice tone="error">{pageError}</InlineNotice>;
  }

  if (!activeFarmId || cameras.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="01 // LIVE OPERATIONS"
          title={t('live.title')}
          subtitle="Real-time CCTV broiler house feeds and behavioral warning indicators."
        />
        <EmptyState
          title={t('live.noCamerasTitle')}
          body={t('live.noCamerasBody')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Compact Editorial Page Header + Camera Selector */}
      <PageHeader
        eyebrow="01 // LIVE OPERATIONS"
        title={t('live.title')}
        subtitle={
          selectedCamera
            ? `${selectedCamera.name} · ${selectedCamera.locationLabel}`
            : 'Select a pen camera to inspect the live feed.'
        }
        actions={
          <div className="flex w-full flex-col gap-1 sm:w-auto sm:min-w-[18rem]">
            <label
              htmlFor="live-camera-select"
              className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted"
            >
              {t('live.selectCamera')}
            </label>
            <select
              id="live-camera-select"
              name="cameraId"
              value={selectedCameraId}
              onChange={(e) => handleSelectCamera(e.target.value)}
              className="cs-input min-h-[44px] py-2 text-sm font-semibold"
            >
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.name} ({cam.locationLabel})
                </option>
              ))}
            </select>
          </div>
        }
      />

      {/* Quick One-Tap Camera Switcher Pills */}
      {cameras.length > 1 && (
        <div aria-label="Quick camera switcher" className="flex flex-wrap items-center gap-2">
          {cameras.map((cam) => {
            const isSelected = cam.id === selectedCameraId;
            const isOnline = cam.status === 'online';
            return (
              <button
                key={cam.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectCamera(cam.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold ${
                  isSelected
                    ? 'border-forest bg-sage text-charcoal shadow-card'
                    : 'border-rule bg-card text-muted hover:bg-cream hover:text-charcoal'
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isOnline ? 'bg-forest' : 'bg-warning'
                  }`}
                  aria-hidden="true"
                />
                <span>{cam.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Unified 4-Part Farmer Status Strip (Compact 2x2 on Phone, 4-Across on Desktop) */}
      <section
        aria-label="Live monitoring status summary"
        className="cs-card grid grid-cols-2 overflow-hidden lg:grid-cols-4"
      >
        {/* 1. Cameras Online */}
        <div className="flex flex-col justify-between gap-1.5 border-b border-r border-rule p-3 sm:gap-2.5 sm:p-5 lg:border-b-0">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted sm:text-xs">
            Cameras online
          </span>
          <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2.5">
            <span className="font-mono text-xl font-bold tracking-tight text-charcoal sm:text-3xl">
              {onlineCamerasCount}/{cameras.length}
            </span>
            <StatusBadge
              tone={onlineCamerasCount === cameras.length ? 'ok' : 'warning'}
              pulse={onlineCamerasCount > 0}
            >
              {onlineCamerasCount === cameras.length ? 'All online' : 'Check camera'}
            </StatusBadge>
          </div>
          <p className="text-[11px] leading-snug text-muted sm:text-xs">
            Active CCTV feeds for this farm
          </p>
        </div>

        {/* 2. Selected Stream Status */}
        <div className="flex flex-col justify-between gap-1.5 border-b border-rule p-3 sm:gap-2.5 sm:p-5 lg:border-b-0 lg:border-r">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted sm:text-xs">
            {t('live.streamStatusLabel')}
          </span>
          <div>
            <StreamStatusPill state={streamState} liveLabel={t('live.streamLive')} />
          </div>
          <p className="truncate font-mono text-[11px] text-muted sm:text-xs">
            CAM ID: {selectedCamera?.id.slice(0, 12)}
          </p>
        </div>

        {/* 3. Chickens Detected in Camera View */}
        <div className="flex flex-col justify-between gap-1.5 border-r border-rule p-3 sm:gap-2.5 sm:p-5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted sm:text-xs">
            {t('live.chickensInViewLabel')}
          </span>
          <span className="font-mono text-xl font-bold tracking-tight text-charcoal sm:text-3xl">
            {liveCount.chickenCount !== null && liveCount.chickenCount !== undefined
              ? liveCount.chickenCount
              : 'Pending'}
          </span>
          <p className="font-mono text-[11px] text-muted sm:text-xs">
            {liveCount.timestamp
              ? `Sampled ${formatManilaShort(liveCount.timestamp)}`
              : 'Awaiting 1-min count sample'}
          </p>
        </div>

        {/* 4. Active Alerts */}
        <div
          className={`flex flex-col justify-between gap-1.5 p-3 sm:gap-2.5 sm:p-5 ${
            activeAlertCount > 0 ? 'bg-warningTint' : 'bg-card'
          }`}
        >
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted sm:text-xs">
            {t('live.activeAlertsLabel')}
          </span>
          <div className="flex flex-wrap items-baseline gap-1.5 sm:gap-2.5">
            <span
              className={`font-mono text-xl font-bold tracking-tight sm:text-3xl ${
                activeAlertCount > 0 ? 'text-warningText' : 'text-charcoal'
              }`}
            >
              {activeAlertCount}
            </span>
            <StatusBadge tone={activeAlertCount > 0 ? 'warning' : 'ok'}>
              {activeAlertCount > 0 ? t('live.needsInspection') : t('live.allClear')}
            </StatusBadge>
          </div>
          <p className="text-[11px] leading-snug text-muted sm:text-xs">{POSSIBLE_ANOMALY_TEXT}</p>
        </div>
      </section>

      <WarningBanner compact />

      {/* Solo Full-Width Live MJPEG Camera Feed (supports auto-landscape Full screen on mobile & desktop) */}
      <section
        ref={feedSectionRef}
        aria-labelledby="mjpeg-feed-heading"
        data-fullscreen-mode={
          !isFullscreen
            ? 'inline'
            : useSimulatedLandscape
              ? 'landscape-fallback'
              : nativeLandscapeLocked
                ? 'landscape-native'
                : 'fullscreen'
        }
        className={
          isFullscreen
            ? useSimulatedLandscape
              ? 'cs-fs-stage-rotated'
              : 'cs-fs-stage'
            : 'overflow-hidden rounded-[22px] border border-ruleStrong bg-card shadow-window'
        }
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b ${
            isFullscreen
              ? 'cs-fs-bar cs-fs-bar-top border-inkRule bg-charcoal py-1.5 text-card sm:py-2.5'
              : 'border-rule bg-cream px-4 py-3 text-charcoal sm:px-6'
          }`}
        >
          <div className="min-w-0">
            <h2
              id="mjpeg-feed-heading"
              className={`font-display text-base font-bold sm:text-lg ${
                isFullscreen ? 'text-card' : 'text-charcoal'
              }`}
            >
              {selectedCamera?.name}
            </h2>
            <p className={`font-mono text-[11px] ${isFullscreen ? 'text-inkMuted' : 'text-muted'}`}>
              {selectedCamera?.locationLabel} · CAM {selectedCamera?.id.slice(0, 8)}
              {isFullscreen && liveCount.chickenCount !== null && liveCount.chickenCount !== undefined
                ? ` · ${liveCount.chickenCount} birds`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StreamStatusPill state={streamState} liveLabel={t('live.streamLive')} />
            {ENABLE_MOCK_PEN_PREVIEW && streamState !== 'live' && (
              <button
                type="button"
                onClick={() => setShowMockPen((prev) => !prev)}
                aria-pressed={showMockPen}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
                  showMockPen
                    ? 'border-forest bg-sage text-charcoal'
                    : 'border-ruleStrong bg-card text-charcoal hover:bg-cream'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${showMockPen ? 'bg-forest' : 'bg-subtle'}`}
                  aria-hidden="true"
                />
                <span>{showMockPen ? 'Mock pen: On' : 'Show mock pen'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleFullscreen}
              aria-pressed={isFullscreen}
              aria-label={isFullscreen ? 'Exit full screen live feed' : 'View live feed full screen'}
              className="cs-btn-secondary px-3 py-1.5 text-xs"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                  <span>Exit full screen</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                  <span>Full screen</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div
          className={
            isFullscreen
              ? 'relative min-h-0 flex-1 w-full bg-charcoal'
              : showingMockPen
                ? 'relative min-h-[340px] w-full bg-charcoal sm:aspect-video'
                : 'relative aspect-[4/3] w-full bg-charcoal sm:aspect-video'
          }
        >
          {/* Real MJPEG stream stays mounted so the moment a physical camera connects it takes over automatically */}
          {streamUrl && (
            <img
              key={`${selectedCameraId}-${retryAttempt}`}
              src={streamUrl}
              alt={`Live MJPEG video feed from ${selectedCamera?.name}`}
              onLoad={() => setStreamState('live')}
              onError={() => setStreamState('retrying')}
              className={`h-full w-full ${isFullscreen ? 'object-contain' : 'object-cover'} ${
                streamState === 'live'
                  ? 'opacity-100'
                  : 'pointer-events-none absolute inset-0 opacity-0'
              }`}
            />
          )}

          {showingMockPen ? (
            <MockPenFeed
              cameraId={selectedCamera?.id}
              cameraName={selectedCamera?.name || 'Pen Camera'}
              locationLabel={selectedCamera?.locationLabel || 'Grower House'}
              farmId={activeFarmId}
              chickenCount={liveCount.chickenCount}
              isFullscreen={isFullscreen}
              onAlertCreated={upsertIncomingAlert}
              onSwitchToRealStream={() => setShowMockPen(false)}
            />
          ) : (
            <>
              {streamState === 'loading' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-ivory px-4 text-center text-charcoal">
                  <p className="font-display text-base font-bold">{t('live.streamLoading')}</p>
                  <p className="font-mono text-xs text-muted">
                    Camera {selectedCamera?.id.slice(0, 8)}
                  </p>
                </div>
              )}

              {streamState === 'retrying' && (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-ivory px-5 text-center text-charcoal"
                >
                  <span className="inline-flex items-center gap-2 rounded-full border border-warningBorder bg-warningTint px-3.5 py-1.5 text-sm font-bold text-charcoal">
                    <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
                    <span>{t('live.streamRetrying')}</span>
                  </span>
                  <p className="font-mono text-xs text-muted">
                    Auto-reconnect in {secondsToRetry}s (attempt #{retryAttempt + 1})
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleManualRetry}
                      className="cs-btn-secondary px-5 py-2 text-sm"
                    >
                      {t('live.retryNow')}
                    </button>
                    {ENABLE_MOCK_PEN_PREVIEW && (
                      <button
                        type="button"
                        onClick={() => setShowMockPen(true)}
                        className="cs-btn-primary px-5 py-2 text-sm"
                      >
                        Show mock pen
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Distinct Per-Alert Bounding Box Color Legend */}
        <div
          className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t text-xs ${
            isFullscreen
              ? 'cs-fs-bar cs-fs-bar-bottom border-inkRule bg-charcoal py-1.5 text-card sm:py-2'
              : 'border-rule bg-ivory px-4 py-3 text-charcoal sm:px-6'
          }`}
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <span
                className="h-2.5 w-2.5 rounded-[3px] border border-forest bg-sage"
                aria-hidden="true"
              />
              <span>Normal flock</span>
            </span>
            {BEHAVIOR_TYPES.map((type) => {
              const info = BEHAVIOR_INFO[type];
              return (
                <span
                  key={type}
                  className="inline-flex items-center gap-1.5 font-medium"
                >
                  <span
                    className={`h-2.5 w-2.5 rounded-[3px] ${info.dotClass}`}
                    aria-hidden="true"
                  />
                  <span>{info.label}</span>
                </span>
              );
            })}
          </div>
          <span className={`font-mono text-[11px] ${isFullscreen ? 'text-inkMuted' : 'text-muted'}`}>
            MJPEG · Asia/Manila
          </span>
        </div>
      </section>

      {/* Lower Split: Interactive Top-Down Pen Map + Clean Live Alert Feed */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left 7 cols: Interactive Top-Down Pen Map & Flagged Visualization */}
        <section aria-labelledby="flagged-viz-heading" className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-forest">
                02 // PEN FLOOR PLOT
              </p>
              <h2
                id="flagged-viz-heading"
                className="font-display text-xl font-bold text-charcoal"
              >
                Latest flagged bird needing inspection
              </h2>
            </div>
            <Link to="/alerts" className="cs-btn-secondary cs-touch px-4 py-2 text-xs">
              <span>Open full alert log</span>
              <ArrowRight className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
            </Link>
          </div>

          {penMapAlerts.length > 0 ? (
            <InteractivePenMap
              alerts={penMapAlerts}
              selectedCameraName={selectedCamera?.name || 'Pen Camera'}
            />
          ) : (
            <div className="cs-card bg-sageSoft p-5">
              <p className="text-base font-bold text-charcoal">
                No behavioral flags recorded right now
              </p>
              <p className="mt-1 text-sm text-muted">
                When a bird triggers an isolation, inactivity, or erratic movement warning, its
                top-down pen position and 60-second trail will appear here immediately.
              </p>
            </div>
          )}
        </section>

        {/* Right 5 cols: Real-Time Farm Alert Feed (Clean, Unclipped on Mobile) */}
        <section
          aria-labelledby="live-alerts-panel-heading"
          className="cs-card overflow-hidden lg:col-span-5"
        >
          <div className="flex items-center justify-between gap-2 border-b border-rule bg-cream px-4 py-3.5 sm:px-5">
            <div>
              <h2
                id="live-alerts-panel-heading"
                className="font-display text-base font-bold text-charcoal"
              >
                {t('live.liveAlertPanelTitle')}
              </h2>
              <p className="font-mono text-[11px] text-muted">Real-time farm warning stream</p>
            </div>
            <Link
              to="/alerts"
              className="cs-touch inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-forest hover:bg-sage"
            >
              <span>{t('live.inspectLink')}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {liveAlerts.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold text-charcoal">All clear on live feed</p>
              <p className="mt-1 text-xs text-muted">{t('live.liveAlertPanelEmpty')}</p>
            </div>
          ) : (
            <ul className="divide-y divide-rule lg:max-h-[30rem] lg:overflow-y-auto">
              {liveAlerts.map((alert) => {
                const info = BEHAVIOR_INFO[alert.behaviorType] || BEHAVIOR_INFO.unclassified;
                return (
                  <li key={alert.id} className="p-4 hover:bg-ivory/60">
                    <div className="flex items-start gap-3">
                      {alert.snapshotData && (
                        <Link
                          to={`/alerts?alert=${encodeURIComponent(alert.id)}`}
                          aria-label={`Inspect snapshot for Track #${alert.trackId}`}
                          className="relative mt-0.5 block w-20 shrink-0 overflow-hidden rounded-[8px] border border-rule bg-charcoal"
                        >
                          <div className="aspect-[16/10] w-full">
                            <img
                              src={alert.snapshotData}
                              alt={`Snapshot preview for Track #${alert.trackId}`}
                              loading="lazy"
                              decoding="async"
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <span
                            className={`absolute right-1 top-1 h-2 w-2 rounded-[2px] border border-card ${info.dotClass}`}
                            aria-hidden="true"
                          />
                        </Link>
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <BehaviorBadge type={alert.behaviorType} showPossible />
                            <CheckStatusBadge status={alert.checkStatus || 'new'} short />
                          </div>
                          <span className="font-mono text-[11px] text-muted">
                            {formatManilaDateTime(alert.detectedAt)}
                          </span>
                        </div>
                        <p className={`text-xs font-semibold ${info.textClass}`}>
                          {POSSIBLE_ANOMALY_TEXT}
                        </p>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                          <span className="font-medium text-charcoal">
                            {alert.cameraName} · {alert.locationLabel}
                          </span>
                          <span className="font-mono">
                            Track #{alert.trackId}
                            {alert.lastKnownX !== null && alert.lastKnownY !== null
                              ? ` · (${Number(alert.lastKnownX).toFixed(2)}, ${Number(
                                  alert.lastKnownY
                                ).toFixed(2)})`
                              : ''}
                          </span>
                        </div>
                        {alert.checkNote && (
                          <p className="truncate text-xs text-muted">
                            <span className="font-semibold text-forest">
                              {alert.checkedByUsername || 'Team'}:
                            </span>{' '}
                            {alert.checkNote}
                          </p>
                        )}
                        <div className="pt-0.5">
                          <Link
                            to={`/alerts?alert=${encodeURIComponent(alert.id)}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-forest hover:underline"
                          >
                            <span>View snapshot &amp; update status</span>
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default LiveMonitoringPage;
