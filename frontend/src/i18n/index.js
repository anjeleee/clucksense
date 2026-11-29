import { messages } from './messages.js';

let currentLocale = 'en';

export function setLocale(locale) {
  if (messages[locale]) {
    currentLocale = locale;
  }
}

export function getLocale() {
  return currentLocale;
}

/**
 * Looks up a dot-separated key in the active locale with fallback to English (`en`).
 */
export function t(keyPath) {
  const parts = keyPath.split('.');
  let activeVal = messages[currentLocale];
  let fallbackVal = messages.en;

  for (const part of parts) {
    activeVal = activeVal?.[part];
    fallbackVal = fallbackVal?.[part];
  }

  return typeof activeVal === 'string' && activeVal.length > 0
    ? activeVal
    : typeof fallbackVal === 'string'
      ? fallbackVal
      : keyPath;
}
