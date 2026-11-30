import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Video,
  Bell,
  BarChart3,
  CalendarCheck,
  Sliders,
  SlidersHorizontal,
  Users,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  Download,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket, useFarmSocketEvent } from '../context/SocketContext.jsx';
import { usePreferences } from '../context/PreferencesContext.jsx';
import { useAppInstall } from '../hooks/useAppInstall.js';
import { ConnectionBanner } from './ConnectionBanner.jsx';
import { BrandMark, BrandWordmark } from './BrandMark.jsx';
import { LiveClock } from './LiveClock.jsx';
import { PreferencesModal } from './PreferencesModal.jsx';
import { BehaviorBadge } from './BehaviorBadge.jsx';
import { BEHAVIOR_INFO, POSSIBLE_ANOMALY_TEXT } from '../constants/domain.js';
import { formatManilaShort } from '../utils/manilaTime.js';
import { t } from '../i18n/index.js';

function getUserInitials(username = '') {
  const clean = String(username).trim();
  if (!clean) return 'CS';
  const parts = clean.split(/[_\s.-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function getMobileScreenTitle(pathname = '') {
  if (pathname.startsWith('/alerts')) return t('nav.alerts');
  if (pathname.startsWith('/history')) return t('nav.history');
  if (pathname.startsWith('/duty')) return t('nav.duty');
  if (pathname.startsWith('/users')) return t('nav.users');
  if (pathname.startsWith('/manager')) return t('nav.manager');
  if (pathname.startsWith('/super-admin')) return 'Super Admin';
  return t('nav.live');
}

export function AppShell({ children }) {
  const {
    user,
    farms,
    activeFarmId,
    activeFarm,
    setSelectedFarmId,
    isSuperAdmin,
    signOut
  } = useAuth();
  const { connected } = useSocket();
  const { preferences, notifyIncomingAlert } = usePreferences();
  const { isStandalone, canInstall, installing, promptInstall } = useAppInstall();
  const location = useLocation();
  const mobileScreenTitle = getMobileScreenTitle(location.pathname);

  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [hasUnreadAlert, setHasUnreadAlert] = useState(false);
  const [liveToast, setLiveToast] = useState(null);

  const userMenuRef = useRef(null);
  const userTriggerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const isManager = user?.role === 'manager';
  const roleLabel = t(`roles.${user?.role || 'staff'}`);
  const initials = getUserInitials(user?.username);

  const monitoringNav = [
    { to: '/dashboard', label: t('nav.live'), shortLabel: 'Live', icon: Video, show: true },
    { to: '/alerts', label: t('nav.alerts'), shortLabel: 'Alerts', icon: Bell, show: true },
    {
      to: '/history',
      label: t('nav.history'),
      shortLabel: 'History',
      icon: BarChart3,
      show: true
    }
  ];

  const operationsNav = [
    {
      to: '/duty',
      label: t('nav.duty'),
      shortLabel: 'Duty',
      icon: CalendarCheck,
      show: !isSuperAdmin
    },
    {
      to: '/users',
      label: t('nav.users'),
      shortLabel: 'Users',
      icon: Users,
      show: isSuperAdmin || isManager
    },
    {
      to: '/manager',
      label: t('nav.manager'),
      shortLabel: 'Farm',
      icon: Sliders,
      show: isManager
    }
  ].filter((item) => item.show);

  // Mobile floating pill dock keeps 4 primary routes (avoiding cramped 6-icon bars on 360px phones)
  const mobileDockNav = isSuperAdmin
    ? [monitoringNav[0], monitoringNav[1], monitoringNav[2], operationsNav[0]]
    : isManager
      ? [monitoringNav[0], monitoringNav[1], monitoringNav[2], operationsNav.find((i) => i.to === '/manager') || operationsNav[0]]
      : [monitoringNav[0], monitoringNav[1], monitoringNav[2], operationsNav[0]].filter(Boolean);

  // Clear unread alert dot when user opens Alerts
  useEffect(() => {
    if (location.pathname.startsWith('/alerts')) {
      setHasUnreadAlert(false);
    }
  }, [location.pathname]);

  // Real-time incoming alert audio + unobtrusive toast while dashboard is open
  const triggerLiveNotification = (alert) => {
    if (!alert) return;
    notifyIncomingAlert(alert);
    if (!alert.isMockDemo && !location.pathname.startsWith('/alerts')) {
      setHasUnreadAlert(true);
    }
    setLiveToast(alert);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setLiveToast(null);
    }, 8000);
  };

  useFarmSocketEvent('alert:new', ({ alert }) => {
    if (!alert || alert.farmId !== activeFarmId) return;
    triggerLiveNotification(alert);
  });

  // Receive multi-device mock pen demo alerts broadcasted across all devices logged into this farm
  useFarmSocketEvent('alert:demo', ({ alert }) => {
    if (!alert || alert.farmId !== activeFarmId) return;
    triggerLiveNotification(alert);
  });

  // Offline/test fallback for local MockPenFeed demo alert triggers
  useEffect(() => {
    const handleMockAlert = (event) => {
      const alert = event?.detail?.alert;
      if (alert) {
        triggerLiveNotification(alert);
      }
    };

    window.addEventListener('clucksense:mock-alert', handleMockAlert);
    return () => window.removeEventListener('clucksense:mock-alert', handleMockAlert);
  });

  useEffect(
    () => () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    },
    []
  );

  useEffect(() => {
    if (!userMenuOpen) return undefined;

    const handlePointerDown = (e) => {
      if (
        userMenuRef.current &&
        !userMenuRef.current.contains(e.target) &&
        userTriggerRef.current &&
        !userTriggerRef.current.contains(e.target)
      ) {
        setUserMenuOpen(false);
      }
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
        userTriggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen]);

  const toastInfo = liveToast
    ? BEHAVIOR_INFO[liveToast.behaviorType] || BEHAVIOR_INFO.unclassified
    : null;

  return (
    <div className="min-h-dvh bg-ivory text-charcoal md:flex">
      <a href="#dashboard-main" className="skip-link visually-hidden">
        Skip to dashboard content
      </a>

      {/* Desktop Crisp White Collapsible Sidebar */}
      <aside
        aria-label="Workspace sidebar"
        className={`hidden md:sticky md:top-0 md:flex md:h-dvh md:shrink-0 md:flex-col md:border-r md:border-rule md:bg-card ${
          sidebarCollapsed ? 'md:w-[74px]' : 'md:w-60'
        }`}
      >
        {/* Sidebar Header + Collapse Button */}
        <div className="border-b border-rule px-4 py-4">
          <div
            className={`flex items-center ${
              sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
            }`}
          >
            <Link
              to="/dashboard"
              title={t('app.name')}
              className="inline-flex min-w-0 items-center gap-2.5 rounded-[10px] py-0.5"
            >
              <BrandMark size="md" priority decorative />
              {!sidebarCollapsed && <BrandWordmark className="block text-lg" />}
            </Link>

            {!sidebarCollapsed && (
              <button
                type="button"
                aria-label="Collapse sidebar"
                aria-expanded={!sidebarCollapsed}
                onClick={() => setSidebarCollapsed(true)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-muted hover:bg-ivory hover:text-charcoal"
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {sidebarCollapsed && (
            <div className="mt-2 flex justify-center">
              <button
                type="button"
                aria-label="Expand sidebar"
                aria-expanded={!sidebarCollapsed}
                onClick={() => setSidebarCollapsed(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-rule bg-card text-muted hover:text-charcoal"
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {!sidebarCollapsed && (
            <div className="mt-4">
              {isSuperAdmin ? (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="sidebar-farm-select"
                    className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted"
                  >
                    {t('app.farmLabel')}
                  </label>
                  <select
                    id="sidebar-farm-select"
                    name="sidebarActiveFarm"
                    value={activeFarmId || ''}
                    onChange={(e) => setSelectedFarmId(e.target.value)}
                    className="cs-input min-h-[44px] py-2 text-sm font-semibold"
                  >
                    {farms.length === 0 && <option value="">No farms registered</option>}
                    {farms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                activeFarm && (
                  <div className="rounded-[12px] border border-rule bg-ivory px-3 py-2.5">
                    <span className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                      {t('app.farmLabel')}
                    </span>
                    <span className="mt-0.5 block truncate text-sm font-bold text-charcoal">
                      {activeFarm.name}
                    </span>
                    {activeFarm.locationLabel && (
                      <span className="block truncate text-xs text-muted">
                        {activeFarm.locationLabel}
                      </span>
                    )}
                  </div>
                )
              )}
            </div>
          )}
        </div>

        {/* Clean Text-Forward Grouped Navigation */}
        <nav aria-label="Primary" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          <div className="space-y-1">
            {!sidebarCollapsed && (
              <p className="px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                Monitoring
              </p>
            )}
            {monitoringNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={sidebarCollapsed ? item.label : undefined}
                  aria-label={sidebarCollapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `flex w-full items-center rounded-[12px] border text-sm font-semibold ${
                      sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between px-3.5 py-2.5'
                    } ${
                      isActive
                        ? 'border-forest bg-sage text-charcoal shadow-card'
                        : 'border-transparent text-muted hover:bg-ivory hover:text-charcoal'
                    }`
                  }
                >
                  {({ isActive }) =>
                    sidebarCollapsed ? (
                      <span className="relative inline-flex">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${isActive ? 'text-forest' : 'text-muted'}`}
                          aria-hidden="true"
                        />
                        {item.to === '/alerts' && hasUnreadAlert && (
                          <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-dockBadge" />
                        )}
                      </span>
                    ) : (
                      <>
                        <span>{item.label}</span>
                        {item.to === '/alerts' && hasUnreadAlert && (
                          <span className="h-2 w-2 rounded-full bg-dockBadge" aria-label="New alerts" />
                        )}
                      </>
                    )
                  }
                </NavLink>
              );
            })}
          </div>

          {operationsNav.length > 0 && (
            <div className="space-y-1">
              {!sidebarCollapsed && (
                <p className="px-3 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Farm &amp; Access
                </p>
              )}
              {operationsNav.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    title={sidebarCollapsed ? item.label : undefined}
                    aria-label={sidebarCollapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      `flex w-full items-center rounded-[12px] border text-sm font-semibold ${
                        sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'px-3.5 py-2.5'
                      } ${
                        isActive
                          ? 'border-forest bg-sage text-charcoal shadow-card'
                          : 'border-transparent text-muted hover:bg-ivory hover:text-charcoal'
                      }`
                    }
                  >
                    {({ isActive }) =>
                      sidebarCollapsed ? (
                        <Icon
                          className={`h-4 w-4 shrink-0 ${isActive ? 'text-forest' : 'text-muted'}`}
                          aria-hidden="true"
                        />
                      ) : (
                        <span>{item.label}</span>
                      )
                    }
                  </NavLink>
                );
              })}
            </div>
          )}
        </nav>

        {/* Sidebar Account & Live Status Footer */}
        <div className="space-y-1.5 border-t border-rule bg-ivory p-3.5">
          {sidebarCollapsed ? (
            <div className="flex justify-center" title={connected ? 'Live' : 'Offline'}>
              <span
                className={`h-2.5 w-2.5 rounded-full ${connected ? 'bg-forest' : 'bg-warning'}`}
                aria-label={connected ? 'Connected live' : 'Offline'}
              />
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-xs font-semibold text-charcoal">
                  {user?.username}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] font-semibold text-charcoal">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      connected ? 'cs-live-pulse bg-forest' : 'bg-warning'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{connected ? 'Live' : 'Offline'}</span>
                </span>
              </div>
              <p className="text-xs font-medium text-muted">{roleLabel}</p>
            </>
          )}
        </div>
      </aside>

      {/* Main Column (Full-bleed Mobile Width + Safe Clearance Above Mobile Navigation) */}
      <div
        className={`flex min-w-0 flex-1 flex-col md:pb-10 ${
          isStandalone ? 'pb-24' : 'pb-24'
        }`}
      >
        {/* Crisp White Single-Row Top Header (adapts to native app bar when installed) */}
        <header className="cs-app-header sticky top-0 z-20 border-b border-rule bg-card px-3 py-2 shadow-card sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1600px] min-w-0 flex-nowrap items-center justify-between gap-2">
            {/* Mobile Brand / Native Installed App Title Bar */}
            {isStandalone ? (
              <div className="flex min-w-0 items-center gap-2.5 md:hidden">
                <BrandMark size="sm" priority decorative />
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-extrabold leading-tight text-charcoal">
                    {mobileScreenTitle}
                  </p>
                  <p className="truncate font-mono text-[10px] font-semibold text-forest">
                    {activeFarm ? activeFarm.name : t('app.name')}
                  </p>
                </div>
              </div>
            ) : (
              <Link
                to="/dashboard"
                className="inline-flex min-w-0 shrink-0 items-center gap-2 rounded-[10px] py-0.5 md:hidden"
              >
                <BrandMark size="sm" priority decorative />
                <BrandWordmark className="block whitespace-nowrap text-base" />
              </Link>
            )}

            {/* Desktop Active Farm Context */}
            <div className="hidden min-w-0 items-center gap-2.5 md:flex">
              <span className="truncate font-mono text-xs font-semibold uppercase tracking-wider text-forest">
                {activeFarm ? activeFarm.name : t('app.subtitle')}
              </span>
              {activeFarm?.locationLabel && (
                <span className="truncate text-xs font-medium text-muted">
                  · {activeFarm.locationLabel}
                </span>
              )}
            </div>

            {/* Right Controls: Live Asia/Manila Clock, Preferences (desktop), Account Menu */}
            <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* Mobile Compact Clock + Live Dot (fits cleanly in 1 row down to 320px) */}
              <div className="inline-flex items-center gap-1.5 rounded-full border border-rule bg-ivory px-2.5 py-1.5 md:hidden">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    connected ? 'cs-live-pulse bg-forest' : 'bg-warning'
                  }`}
                  aria-hidden="true"
                />
                <LiveClock compact hideZone />
              </div>

              {/* Desktop Full Clock */}
              <div className="hidden md:block">
                <LiveClock />
              </div>

              {/* Desktop Preferences Trigger (mobile uses bottom dock Preferences button) */}
              <button
                type="button"
                onClick={() => setPrefsOpen(true)}
                aria-label="Dashboard preferences"
                className="cs-btn-secondary hidden px-3.5 py-2 text-xs md:inline-flex"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    preferences.soundEnabled ? 'bg-forest' : 'bg-subtle'
                  }`}
                  aria-hidden="true"
                />
                <span>Preferences</span>
              </button>

              {/* Account Menu Trigger (compact circle on phone, pill on desktop -> zero overflow) */}
              <button
                ref={userTriggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
                aria-controls="app-user-menu"
                aria-label={`${t('app.userMenu')}: ${user?.username || 'account'}`}
                onClick={() => setUserMenuOpen((prev) => !prev)}
                className="cs-btn-secondary px-1.5 py-1.5 text-sm md:px-3.5 md:py-2"
              >
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-sage font-mono text-[11px] font-bold text-forest md:h-6 md:w-6">
                  {initials}
                </span>
                <span className="hidden max-w-[9rem] truncate font-mono text-xs md:inline lg:text-sm">
                  {user?.username}
                </span>
                <ChevronDown className="hidden h-4 w-4 text-muted md:inline" aria-hidden="true" />
              </button>

              {userMenuOpen && (
                <div
                  ref={userMenuRef}
                  id="app-user-menu"
                  role="menu"
                  aria-label={t('app.userMenu')}
                  onBlur={(e) => {
                    if (
                      e.relatedTarget &&
                      !userMenuRef.current?.contains(e.relatedTarget) &&
                      e.relatedTarget !== userTriggerRef.current
                    ) {
                      setUserMenuOpen(false);
                    }
                  }}
                  className="absolute right-0 top-full z-40 mt-2 w-64 max-w-[calc(100dvw-1.5rem)] rounded-[16px] border border-rule bg-card p-2 shadow-popover"
                >
                  <div className="border-b border-rule px-3 py-2.5">
                    <p className="truncate font-mono text-sm font-semibold text-charcoal">
                      {user?.username}
                    </p>
                    <p className="text-xs text-muted">{roleLabel}</p>
                    {activeFarm && (
                      <p className="mt-1 flex items-center gap-1.5 truncate text-xs font-medium text-forest">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            connected ? 'bg-forest' : 'bg-warning'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{activeFarm.name}</span>
                      </p>
                    )}
                  </div>

                  <div className="mt-1.5 space-y-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setPrefsOpen(true);
                      }}
                      className="flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-left text-sm font-semibold text-charcoal hover:bg-ivory"
                    >
                      <span>Preferences &amp; Sound</span>
                      <span className="font-mono text-[11px] text-muted">
                        {preferences.soundEnabled ? 'On' : 'Muted'}
                      </span>
                    </button>

                    {isManager && (
                      <Link
                        to="/users"
                        role="menuitem"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex w-full items-center rounded-[10px] px-3 py-2 text-sm font-semibold text-charcoal hover:bg-ivory md:hidden"
                      >
                        {t('nav.users')}
                      </Link>
                    )}

                    {isManager && (
                      <Link
                        to="/duty"
                        role="menuitem"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex w-full items-center rounded-[10px] px-3 py-2 text-sm font-semibold text-charcoal hover:bg-ivory md:hidden"
                      >
                        {t('nav.duty')}
                      </Link>
                    )}

                    {canInstall && (
                      <button
                        type="button"
                        role="menuitem"
                        aria-disabled={installing || undefined}
                        onClick={() => {
                          if (installing) return;
                          setUserMenuOpen(false);
                          promptInstall();
                        }}
                        className="flex w-full items-center justify-between rounded-[10px] px-3 py-2 text-left text-sm font-semibold text-forest hover:bg-sageSoft"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Install CluckSense App</span>
                        </span>
                      </button>
                    )}

                    {!isStandalone && (
                      <Link
                        to="/"
                        role="menuitem"
                        onClick={() => setUserMenuOpen(false)}
                        className="flex w-full items-center rounded-[10px] px-3 py-2 text-sm font-semibold text-charcoal hover:bg-ivory"
                      >
                        {t('app.publicHome')}
                      </Link>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setUserMenuOpen(false);
                        signOut();
                      }}
                      className="flex w-full items-center rounded-[10px] px-3 py-2 text-left text-sm font-semibold text-warningText hover:bg-warningTint"
                    >
                      {t('app.signOut')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <ConnectionBanner requireSocket socketConnected={connected} />

        {/* Unobtrusive Real-Time Incoming Alert Toast */}
        {liveToast && toastInfo && (
          <div
            role="status"
            aria-live="polite"
            className="fixed right-3 top-16 z-30 w-[min(calc(100dvw-1.5rem),23rem)] rounded-[16px] border border-ruleStrong bg-card p-4 shadow-popover sm:right-4 sm:top-20"
          >
            <div className="flex items-start justify-between gap-2">
              <BehaviorBadge type={liveToast.behaviorType} showPossible />
              <button
                type="button"
                aria-label="Dismiss live alert notification"
                onClick={() => setLiveToast(null)}
                className="inline-flex h-8 w-8 min-h-0 min-w-0 items-center justify-center rounded-full text-muted hover:bg-ivory hover:text-charcoal"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 text-sm font-bold text-charcoal">
              {liveToast.cameraName} · Track #{liveToast.trackId}
            </p>
            <p className={`mt-0.5 text-xs font-semibold ${toastInfo.textClass}`}>
              {POSSIBLE_ANOMALY_TEXT}
            </p>
            <div className="mt-2.5 flex items-center justify-between text-xs text-muted">
              <span className="font-mono">{formatManilaShort(liveToast.detectedAt)}</span>
              <Link
                to="/alerts"
                onClick={() => setLiveToast(null)}
                className="font-semibold text-forest hover:underline"
              >
                Inspect alert
              </Link>
            </div>
          </div>
        )}

        <main
          id="dashboard-main"
          className="mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-3 py-4 sm:px-6 sm:py-6 lg:px-8"
        >
          {/* Mobile Super Admin Farm Switcher inside content flow so top header stays 1 clean row */}
          {isSuperAdmin && (
            <div className="mb-4 md:hidden">
              <label htmlFor="mobile-farm-select" className="visually-hidden">
                {t('app.farmLabel')}
              </label>
              <select
                id="mobile-farm-select"
                name="mobileActiveFarm"
                value={activeFarmId || ''}
                onChange={(e) => setSelectedFarmId(e.target.value)}
                className="cs-input min-h-[44px] py-2 text-sm font-semibold"
              >
                {farms.length === 0 && <option value="">No farms registered</option>}
                {farms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation (< md): Edge-to-Edge Native Tab Bar in Installed App, Floating Pill Dock in Browser */}
      {isStandalone ? (
        <nav aria-label="Mobile primary" className="cs-native-tab-bar z-30 md:hidden">
          <ul className="mx-auto grid max-w-lg grid-flow-col auto-cols-fr items-center">
            {mobileDockNav.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.to} className="min-w-0">
                  <NavLink
                    to={item.to}
                    aria-label={item.label}
                    className="cs-native-tab-link relative flex w-full flex-col items-center justify-center gap-0.5 rounded-[12px] px-1 py-1 text-[11px] font-semibold"
                  >
                    <span className="cs-native-tab-pill relative inline-flex h-7 w-12 items-center justify-center rounded-full">
                      <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      {item.to === '/alerts' && hasUnreadAlert && (
                        <span
                          className="absolute right-2.5 top-1 h-2 w-2 rounded-full bg-dockBadge"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="truncate leading-none">{item.shortLabel}</span>
                  </NavLink>
                </li>
              );
            })}
            <li className="min-w-0">
              <button
                type="button"
                aria-label="Dashboard preferences"
                onClick={() => setPrefsOpen(true)}
                className="cs-native-tab-link relative flex w-full flex-col items-center justify-center gap-0.5 rounded-[12px] px-1 py-1 text-[11px] font-semibold"
              >
                <span className="cs-native-tab-pill relative inline-flex h-7 w-12 items-center justify-center rounded-full">
                  <SlidersHorizontal className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  {preferences.soundEnabled && (
                    <span
                      className="absolute right-2.5 top-1 h-1.5 w-1.5 rounded-full bg-forest"
                      aria-hidden="true"
                    />
                  )}
                </span>
                <span className="truncate leading-none">Prefs</span>
              </button>
            </li>
          </ul>
        </nav>
      ) : (
        <nav aria-label="Mobile primary" className="mobile-bottom-bar z-30 md:hidden">
          <div className="cs-mobile-dock px-2 py-1.5">
            <ul className="grid grid-flow-col auto-cols-fr items-center gap-1">
              {mobileDockNav.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to} className="flex justify-center">
                    <NavLink
                      to={item.to}
                      aria-label={item.label}
                      className="cs-mobile-dock-link relative flex h-11 w-full items-center justify-center rounded-full"
                    >
                      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                      {item.to === '/alerts' && hasUnreadAlert && (
                        <span
                          className="absolute right-3 top-2 h-2 w-2 rounded-full bg-dockBadge"
                          aria-hidden="true"
                        />
                      )}
                      <span className="visually-hidden">{item.shortLabel}</span>
                    </NavLink>
                  </li>
                );
              })}
              <li className="flex justify-center">
                <button
                  type="button"
                  aria-label="Dashboard preferences"
                  onClick={() => setPrefsOpen(true)}
                  className="cs-mobile-dock-link relative flex h-11 w-full items-center justify-center rounded-full"
                >
                  <SlidersHorizontal className="h-5 w-5 shrink-0" aria-hidden="true" />
                  {preferences.soundEnabled && (
                    <span
                      className="absolute right-3 top-2.5 h-1.5 w-1.5 rounded-full bg-forest"
                      aria-hidden="true"
                    />
                  )}
                </button>
              </li>
            </ul>
          </div>
        </nav>
      )}

      <PreferencesModal open={prefsOpen} onClose={() => setPrefsOpen(false)} />
    </div>
  );
}
