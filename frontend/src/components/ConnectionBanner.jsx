import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { t } from '../i18n/index.js';

/**
 * Displays an accessible warning banner whenever browser network connectivity
 * or the live Socket.IO connection (passed via prop by AppShell) is lost.
 * Kept free of SocketContext imports so public/login chunks do not bundle Socket.IO.
 */
export function ConnectionBanner({ requireSocket = true, socketConnected = false }) {
  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [graceElapsed, setGraceElapsed] = useState(false);

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!requireSocket) return undefined;
    if (socketConnected) {
      setGraceElapsed(true);
      return undefined;
    }
    const timer = setTimeout(() => setGraceElapsed(true), 2500);
    return () => clearTimeout(timer);
  }, [requireSocket, socketConnected]);

  const showOffline = !browserOnline;
  const showSocketLost = browserOnline && requireSocket && graceElapsed && !socketConnected;

  if (!showOffline && !showSocketLost) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-start gap-2.5 border-b border-warningBorder bg-warningTint px-4 py-3 text-sm font-medium text-charcoal"
    >
      <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-warningText" aria-hidden="true" />
      <span>{showOffline ? t('app.browserOffline') : t('app.connectionLost')}</span>
    </div>
  );
}
