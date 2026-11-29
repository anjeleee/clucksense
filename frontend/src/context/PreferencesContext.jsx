import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { BEHAVIOR_INFO, BEHAVIOR_TYPES } from '../constants/domain.js';
import { playAlertSound, unlockAlertAudio } from '../utils/alertSound.js';

const STORAGE_KEY = 'clucksense_dashboard_prefs_v1';

export const DEFAULT_PREFERENCES = {
  soundEnabled: true,
  soundTone: 'chime',
  soundVolume: 0.7,
  browserNotifications: false,
  clockFormat: '12h',
  soundBehaviors: {
    isolation: true,
    prolonged_inactivity: true,
    erratic_movement: true,
    unclassified: true
  }
};

function readStoredPreferences() {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      soundBehaviors: {
        ...DEFAULT_PREFERENCES.soundBehaviors,
        ...(parsed.soundBehaviors || {})
      }
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

const PreferencesContext = createContext({
  preferences: DEFAULT_PREFERENCES,
  updatePreferences: () => {},
  resetPreferences: () => {},
  playTestSound: () => false,
  notifyIncomingAlert: () => {}
});

export function PreferencesProvider({ children }) {
  const [preferences, setPreferences] = useState(readStoredPreferences);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage quota errors
    }
  }, [preferences]);

  // Unlock browser Web Audio on first user interaction so incoming alerts from other devices chime cleanly
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const unlockOnce = () => {
      unlockAlertAudio();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
  }, []);

  const updatePreferences = useCallback((patch) => {
    setPreferences((prev) => ({
      ...prev,
      ...patch,
      soundBehaviors: patch.soundBehaviors
        ? { ...prev.soundBehaviors, ...patch.soundBehaviors }
        : prev.soundBehaviors
    }));
  }, []);

  const resetPreferences = useCallback(() => {
    setPreferences(DEFAULT_PREFERENCES);
  }, []);

  const playTestSound = useCallback(
    (override = {}) =>
      playAlertSound({
        tone: override.soundTone || preferences.soundTone,
        volume: override.soundVolume ?? preferences.soundVolume
      }),
    [preferences.soundTone, preferences.soundVolume]
  );

  const notifyIncomingAlert = useCallback(
    (alert) => {
      if (!alert) return;
      const behaviorKey = BEHAVIOR_TYPES.includes(alert.behaviorType)
        ? alert.behaviorType
        : 'unclassified';

      if (preferences.soundEnabled && preferences.soundBehaviors[behaviorKey] !== false) {
        playAlertSound({
          tone: preferences.soundTone,
          volume: preferences.soundVolume
        });
      }

      if (
        preferences.browserNotifications &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted' &&
        document.visibilityState === 'hidden'
      ) {
        const info = BEHAVIOR_INFO[behaviorKey] || BEHAVIOR_INFO.unclassified;
        const notifTitle = `CluckSense: ${info.possibleLabel}`;
        const notifOptions = {
          body: `${alert.cameraName || 'Pen camera'} (Track #${alert.trackId}). Possible anomaly, please inspect.`,
          tag: `clucksense-alert-${alert.id}`
        };
        try {
          new window.Notification(notifTitle, notifOptions);
        } catch {
          // Android Chrome requires ServiceWorkerRegistration.showNotification instead of `new Notification()`
          navigator.serviceWorker?.ready
            ?.then((reg) => reg.showNotification?.(notifTitle, notifOptions))
            .catch(() => {});
        }
      }
    },
    [preferences]
  );

  const value = useMemo(
    () => ({
      preferences,
      updatePreferences,
      resetPreferences,
      playTestSound,
      notifyIncomingAlert
    }),
    [preferences, updatePreferences, resetPreferences, playTestSound, notifyIncomingAlert]
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  return useContext(PreferencesContext);
}
