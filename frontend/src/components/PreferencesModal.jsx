import React, { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { ModalDialog } from './ModalDialog.jsx';
import { usePreferences } from '../context/PreferencesContext.jsx';
import { ALERT_SOUND_OPTIONS } from '../utils/alertSound.js';
import { BEHAVIOR_INFO, BEHAVIOR_TYPES } from '../constants/domain.js';

export function PreferencesModal({ open, onClose }) {
  const { preferences, updatePreferences, resetPreferences, playTestSound } = usePreferences();
  const [notifStatus, setNotifStatus] = useState('');

  async function handleBrowserNotifToggle(checked) {
    setNotifStatus('');
    if (!checked) {
      updatePreferences({ browserNotifications: false });
      return;
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotifStatus('Browser pop-up notifications are not supported on this device.');
      updatePreferences({ browserNotifications: false });
      return;
    }

    if (window.Notification.permission === 'granted') {
      updatePreferences({ browserNotifications: true });
      return;
    }

    if (window.Notification.permission === 'denied') {
      setNotifStatus('Notifications are blocked in your browser settings.');
      updatePreferences({ browserNotifications: false });
      return;
    }

    try {
      const permission = await window.Notification.requestPermission();
      if (permission === 'granted') {
        updatePreferences({ browserNotifications: true });
      } else {
        setNotifStatus('Permission was not granted for browser pop-up notifications.');
        updatePreferences({ browserNotifications: false });
      }
    } catch {
      updatePreferences({ browserNotifications: false });
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title="Dashboard Preferences"
      subtitle="Saved on this device for alerts and clock display"
      maxWidth="34rem"
    >
      <div className="space-y-4 text-sm">
        {/* 1. Sound Notification Toggle & Controls */}
        <section className="space-y-3.5 rounded-[14px] border border-rule bg-ivory p-3.5 sm:p-4">
          <label
            htmlFor="pref-sound-enabled"
            className="flex w-full cursor-pointer items-center justify-between gap-3 font-semibold text-charcoal"
          >
            <div className="min-w-0">
              <span className="block text-sm">Play sound for live alerts</span>
              <span className="mt-0.5 block text-xs font-normal text-muted">
                Chime when a new alert arrives while the dashboard is open.
              </span>
            </div>
            <input
              id="pref-sound-enabled"
              type="checkbox"
              role="switch"
              checked={Boolean(preferences.soundEnabled)}
              onChange={(e) => updatePreferences({ soundEnabled: e.target.checked })}
              className="cs-switch"
            />
          </label>

          {/* Sound Tone Picker */}
          <div className="space-y-2 border-t border-rule pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
                Alert sound style
              </span>
              <button
                type="button"
                onClick={() => playTestSound()}
                className="cs-btn-secondary px-3 py-1.5 text-xs"
              >
                <Volume2 className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                <span>Test sound</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {ALERT_SOUND_OPTIONS.map((opt) => {
                const selected = preferences.soundTone === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    disabled={!preferences.soundEnabled}
                    onClick={() => {
                      updatePreferences({ soundTone: opt.id });
                      playTestSound({ soundTone: opt.id });
                    }}
                    className={`rounded-[12px] border px-3 py-2 text-left disabled:opacity-50 ${
                      selected
                        ? 'border-forest bg-sage text-charcoal shadow-card'
                        : 'border-rule bg-card text-charcoal hover:bg-cream'
                    }`}
                  >
                    <span className="block text-xs font-bold">{opt.label}</span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                      {opt.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Volume Slider */}
          <div className="space-y-1.5 border-t border-rule pt-3">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="pref-sound-volume" className="font-semibold text-charcoal">
                Notification volume
              </label>
              <span className="font-mono font-semibold text-muted">
                {Math.round((preferences.soundVolume ?? 0.7) * 100)}%
              </span>
            </div>
            <input
              id="pref-sound-volume"
              type="range"
              min="0.2"
              max="1"
              step="0.1"
              disabled={!preferences.soundEnabled}
              value={preferences.soundVolume ?? 0.7}
              onChange={(e) => updatePreferences({ soundVolume: Number(e.target.value) })}
              className="w-full accent-forest disabled:opacity-50"
            />
          </div>

          {/* Per-Behavior Sound Toggles (compact 2-column grid on mobile & desktop) */}
          <div className="space-y-2 border-t border-rule pt-3">
            <span className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-muted">
              Sound trigger by alert type
            </span>
            <div className="grid grid-cols-2 gap-2">
              {BEHAVIOR_TYPES.map((type) => {
                const info = BEHAVIOR_INFO[type];
                const enabled = preferences.soundBehaviors?.[type] !== false;
                return (
                  <label
                    key={type}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-[10px] border px-2.5 py-2 text-xs font-semibold ${
                      enabled && preferences.soundEnabled
                        ? 'border-forest/40 bg-card text-charcoal'
                        : 'border-rule bg-card/70 text-muted'
                    }`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${info.dotClass}`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{info.label}</span>
                    </span>
                    <input
                      type="checkbox"
                      disabled={!preferences.soundEnabled}
                      checked={enabled}
                      onChange={(e) =>
                        updatePreferences({
                          soundBehaviors: { [type]: e.target.checked }
                        })
                      }
                      className="h-4 w-4 shrink-0"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        </section>

        {/* 2. Browser Background Notifications */}
        <section className="space-y-2 rounded-[14px] border border-rule bg-ivory p-3.5 sm:p-4">
          <label
            htmlFor="pref-browser-notif"
            className="flex w-full cursor-pointer items-center justify-between gap-3 font-semibold text-charcoal"
          >
            <div className="min-w-0">
              <span className="block text-sm">Background browser alert pop-up</span>
              <span className="mt-0.5 block text-xs font-normal text-muted">
                Show a device notification if an alert arrives while this tab is minimized.
              </span>
            </div>
            <input
              id="pref-browser-notif"
              type="checkbox"
              role="switch"
              checked={Boolean(preferences.browserNotifications)}
              onChange={(e) => handleBrowserNotifToggle(e.target.checked)}
              className="cs-switch"
            />
          </label>
          {notifStatus && <p className="text-xs font-medium text-warningText">{notifStatus}</p>}
        </section>

        {/* 3. Clock Format */}
        <section className="rounded-[14px] border border-rule bg-ivory p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="block text-sm font-semibold text-charcoal">
                Dashboard clock (Asia/Manila)
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                12-hour (AM/PM) or 24-hour time format.
              </span>
            </div>
            <div
              role="group"
              aria-label="Clock format"
              className="inline-flex rounded-full border border-rule bg-card p-1"
            >
              {[
                { id: '12h', label: '12-hour' },
                { id: '24h', label: '24-hour' }
              ].map((fmt) => {
                const active = preferences.clockFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updatePreferences({ clockFormat: fmt.id })}
                    className={`rounded-full px-3 py-1 font-mono text-xs font-semibold ${
                      active ? 'bg-forest text-card' : 'text-muted hover:text-charcoal'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <div className="flex items-center justify-between gap-3 border-t border-rule pt-3">
          <button
            type="button"
            onClick={resetPreferences}
            className="text-xs font-semibold text-muted underline decoration-ruleStrong underline-offset-2 hover:text-charcoal"
          >
            Reset to defaults
          </button>
          <button type="button" onClick={onClose} className="cs-btn-primary px-5 py-2 text-sm">
            Done
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
