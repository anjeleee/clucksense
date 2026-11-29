import { formatManilaDateTime } from './manilaTime.js';
import { CHECK_STATUS_INFO } from '../constants/domain.js';

/**
 * Computes today's YYYY-MM-DD string in Asia/Manila time.
 */
export function getTodayManilaYmd(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;
  return `${year}-${month}-${day}`;
}

export function resolvePeriodLabel({ startDate, endDate, todayManila = getTodayManilaYmd() }) {
  if (startDate && endDate) {
    if (startDate === endDate) {
      return startDate === todayManila ? 'Today' : startDate;
    }
    return `${startDate} to ${endDate}`;
  }
  if (startDate) {
    return startDate === todayManila ? 'Today' : `From ${startDate}`;
  }
  if (endDate) {
    return `Up to ${endDate}`;
  }
  return 'All recorded dates';
}

/**
 * Builds the top one-line Monitoring History summary strictly from fixed templates
 * and database counts: zero AI APIs, zero causes, zero diagnoses, zero health advice.
 *
 * Example:
 * "Today: 5 alerts (3 isolation, 2 prolonged inactivity). Most alerts came from Camera 2. Alerts are warning indicators for closer inspection."
 */
export function buildHistorySummaryLine({
  periodLabel = 'Selected period',
  totalAlerts = 0,
  byType = [],
  topCamera = null
}) {
  const count = Number(totalAlerts || 0);
  if (count <= 0) {
    return `${periodLabel}: 0 alerts recorded. Alerts are warning indicators for closer inspection.`;
  }

  const nonZeroTypes = [...byType]
    .filter((item) => Number(item.count) > 0)
    .sort((a, b) => Number(b.count) - Number(a.count));

  const breakdown = nonZeroTypes
    .map((item) => `${Number(item.count)} ${String(item.label || item.behaviorType).toLowerCase()}`)
    .join(', ');

  const breakdownPart = breakdown ? ` (${breakdown})` : '';
  const topCameraPart =
    topCamera?.cameraName && Number(topCamera.count) > 0
      ? ` Most alerts came from ${topCamera.cameraName}.`
      : '';

  return `${periodLabel}: ${count} ${
    count === 1 ? 'alert' : 'alerts'
  }${breakdownPart}.${topCameraPart} Alerts are warning indicators for closer inspection.`;
}

function escapeCsvCell(raw) {
  if (raw === null || raw === undefined) return '';
  let str = String(raw);
  // Prevent spreadsheet formula injection on user-editable strings
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Serializes farm-scoped alert rows into a clean CSV string (timestamps in Asia/Manila).
 * Never includes RTSP URLs, phone numbers, or SMS recipient identities.
 */
export function buildAlertsCsv(alerts = []) {
  const headers = [
    'Detected At (Asia/Manila)',
    'Camera',
    'Location',
    'Behavior Type',
    'Track ID',
    'Chickens Detected in Camera View',
    'Last Known X',
    'Last Known Y',
    'Check Status',
    'Checked By',
    'Shift Note',
    'Disclaimer'
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const a of alerts) {
    const checkKey = a.checkStatus && CHECK_STATUS_INFO[a.checkStatus] ? a.checkStatus : 'new';
    const row = [
      formatManilaDateTime(a.detectedAt),
      a.cameraName || '',
      a.locationLabel || '',
      a.behaviorLabel || a.behaviorType || '',
      a.trackId ?? '',
      a.chickenCount ?? '',
      a.lastKnownX ?? '',
      a.lastKnownY ?? '',
      CHECK_STATUS_INFO[checkKey].label,
      a.checkedByUsername || '',
      a.checkNote || '',
      'Warning indicator for closer inspection (not a diagnosis)'
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  return lines.join('\r\n');
}
