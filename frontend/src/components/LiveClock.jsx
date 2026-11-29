import React, { useEffect, useState } from 'react';
import { usePreferences } from '../context/PreferencesContext.jsx';

function formatManilaClockParts(date, hour12 = true) {
  try {
    const timeStr = new Intl.DateTimeFormat('en-PH', {
      timeZone: 'Asia/Manila',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12
    }).format(date);

    const shortTimeStr = new Intl.DateTimeFormat('en-PH', {
      timeZone: 'Asia/Manila',
      hour: '2-digit',
      minute: '2-digit',
      hour12
    }).format(date);

    const dateStr = new Intl.DateTimeFormat('en-PH', {
      timeZone: 'Asia/Manila',
      month: 'short',
      day: '2-digit',
      year: 'numeric'
    }).format(date);

    return { timeStr, shortTimeStr, dateStr };
  } catch {
    return {
      timeStr: date.toISOString().slice(11, 19),
      shortTimeStr: date.toISOString().slice(11, 16),
      dateStr: date.toISOString().slice(0, 10)
    };
  }
}

/**
 * Live-ticking Asia/Manila (PHT) dashboard clock respecting the user's 12h/24h preference.
 */
export function LiveClock({ compact = false, hideZone = false, className = '' }) {
  const { preferences } = usePreferences();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const hour12 = preferences.clockFormat !== '24h';
  const { timeStr, shortTimeStr, dateStr } = formatManilaClockParts(now, hour12);

  if (compact) {
    return (
      <time
        dateTime={now.toISOString()}
        aria-label={`Current time in Asia/Manila: ${timeStr} PHT`}
        className={`font-mono text-[11px] font-semibold whitespace-nowrap text-charcoal sm:text-xs ${className}`}
      >
        {shortTimeStr}
        {!hideZone && <span className="ml-1 text-muted">PHT</span>}
      </time>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border border-rule bg-card px-3.5 py-1.5 font-mono text-xs shadow-card ${className}`}
    >
      <time dateTime={now.toISOString()} className="font-semibold text-charcoal">
        {timeStr}
      </time>
      <span className="text-muted">PHT</span>
      <span className="hidden h-3 w-px bg-rule lg:inline-block" aria-hidden="true" />
      <span className="hidden text-muted lg:inline">{dateStr}</span>
    </div>
  );
}
