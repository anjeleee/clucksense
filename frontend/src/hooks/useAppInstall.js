import { useCallback, useEffect, useState } from 'react';

let deferredInstallPrompt = null;
const promptListeners = new Set();

function notifyPromptListeners() {
  for (const listener of promptListeners) {
    listener(deferredInstallPrompt);
  }
}

let globalInstallListenersAttached = false;

function ensureGlobalInstallListeners() {
  if (globalInstallListenersAttached || typeof window === 'undefined') return;
  globalInstallListenersAttached = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    notifyPromptListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    notifyPromptListeners();
  });
}

export function detectStandaloneMode() {
  if (typeof window === 'undefined') return false;
  const matchesMedia =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches);
  const iosStandalone = window.navigator?.standalone === true;
  return Boolean(matchesMedia || iosStandalone);
}

function supportsWebInstallApi() {
  return (
    typeof Navigator !== 'undefined' &&
    typeof Navigator.prototype?.install === 'function'
  );
}

/**
 * Progressive-enhancement hook for detecting installed standalone PWA mode and
 * offering an optional in-page install trigger only when the browser supports
 * `navigator.install()` or has fired `beforeinstallprompt`.
 */
export function useAppInstall() {
  const [isStandalone, setIsStandalone] = useState(() => detectStandaloneMode());
  const [hasDeferredPrompt, setHasDeferredPrompt] = useState(() =>
    Boolean(deferredInstallPrompt)
  );
  const [installing, setInstalling] = useState(false);
  const [installStatus, setInstallStatus] = useState('');

  useEffect(() => {
    ensureGlobalInstallListeners();
    setHasDeferredPrompt(Boolean(deferredInstallPrompt));

    const handlePromptChange = (nextPrompt) => {
      setHasDeferredPrompt(Boolean(nextPrompt));
      setIsStandalone(detectStandaloneMode());
    };
    promptListeners.add(handlePromptChange);

    const standaloneQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;

    const handleDisplayModeChange = () => {
      setIsStandalone(detectStandaloneMode());
    };

    if (standaloneQuery) {
      if (typeof standaloneQuery.addEventListener === 'function') {
        standaloneQuery.addEventListener('change', handleDisplayModeChange);
      } else if (typeof standaloneQuery.addListener === 'function') {
        standaloneQuery.addListener(handleDisplayModeChange);
      }
    }

    return () => {
      promptListeners.delete(handlePromptChange);
      if (standaloneQuery) {
        if (typeof standaloneQuery.removeEventListener === 'function') {
          standaloneQuery.removeEventListener('change', handleDisplayModeChange);
        } else if (typeof standaloneQuery.removeListener === 'function') {
          standaloneQuery.removeListener(handleDisplayModeChange);
        }
      }
    };
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.displayMode = isStandalone ? 'standalone' : 'browser';
    }
  }, [isStandalone]);

  const supportsWebInstall = supportsWebInstallApi();
  const canInstall = !isStandalone && (supportsWebInstall || hasDeferredPrompt);

  const promptInstall = useCallback(async () => {
    if (installing || isStandalone) return;
    setInstalling(true);
    setInstallStatus('');

    try {
      if (supportsWebInstallApi()) {
        // Call directly inside the click handler to retain transient user activation.
        await navigator.install();
        setInstallStatus('CluckSense app installed.');
      } else if (deferredInstallPrompt) {
        // Single-use event: save and clear before awaiting the user's choice.
        const promptEvent = deferredInstallPrompt;
        deferredInstallPrompt = null;
        notifyPromptListeners();
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        setInstallStatus(
          choice?.outcome === 'accepted'
            ? 'CluckSense app installed.'
            : 'Installation canceled.'
        );
      }
    } catch (error) {
      if (error?.name === 'AbortError') {
        setInstallStatus('Installation canceled.');
      } else {
        setInstallStatus('Installation could not start.');
      }
    } finally {
      setInstalling(false);
    }
  }, [installing, isStandalone]);

  return {
    isStandalone,
    canInstall,
    installing,
    installStatus,
    promptInstall
  };
}

/**
 * Test helper to reset captured single-use install prompt state between unit tests.
 */
export function __resetInstallPromptForTests() {
  deferredInstallPrompt = null;
  notifyPromptListeners();
}
