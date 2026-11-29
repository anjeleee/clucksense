const MANILA_TIMEZONE = 'Asia/Manila';

/**
 * Formats a Date or ISO timestamptz into Asia/Manila (PHT, UTC+8) readable string.
 */
export function formatInManila(dateInput, options = {}) {
  if (!dateInput) return '';
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';

  const defaultOptions = {
    timeZone: MANILA_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    ...options
  };

  return `${new Intl.DateTimeFormat('en-PH', defaultOptions).format(date)} PHT`;
}

/**
 * Returns the YYYY-MM-DD calendar date in Asia/Manila (used for `duty_assignments` and `sms_usage`).
 */
export function getManilaDateString(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MANILA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

/**
 * Truncates a Date or ISO timestamp down to the exact minute boundary (for 1-per-minute `camera_counts`).
 */
export function truncateToMinute(dateInput = new Date()) {
  const d = dateInput instanceof Date ? new Date(dateInput.getTime()) : new Date(dateInput);
  d.setUTCSeconds(0, 0);
  return d;
}

/**
 * Truncates a Date or ISO timestamp down to the exact 1-second boundary (for 1Hz pre-alert `tracking_records`).
 */
export function truncateToSecond(dateInput = new Date()) {
  const d = dateInput instanceof Date ? new Date(dateInput.getTime()) : new Date(dateInput);
  d.setUTCMilliseconds(0);
  return d;
}

export { MANILA_TIMEZONE };
