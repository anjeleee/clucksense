import { formatInManila } from '../utils/timezone.js';

export const ROLES = Object.freeze(['super_admin', 'manager', 'staff']);

export const BEHAVIOR_TYPES = Object.freeze([
  'isolation',
  'prolonged_inactivity',
  'erratic_movement',
  'unclassified'
]);

export const CAMERA_STATUSES = Object.freeze([
  'online',
  'offline',
  'degraded',
  'maintenance'
]);

export const ALERT_SMS_STATUSES = Object.freeze([
  'pending',
  'sent',
  'delivered',
  'failed',
  'skipped',
  'none'
]);

export const QUEUE_SMS_STATUSES = Object.freeze([
  'pending',
  'sent',
  'delivered',
  'failed',
  'skipped'
]);

export const ALERT_DISCLAIMER =
  'Behavioral warning indicator for closer physical inspection — never a veterinary diagnosis.';

export const BEHAVIOR_META = Object.freeze({
  isolation: {
    label: 'Isolation',
    guidance:
      'Bird detected separated from the main flock group — perform a closer physical check of the pen area.'
  },
  prolonged_inactivity: {
    label: 'Prolonged Inactivity',
    guidance:
      'Sustained low movement beyond threshold — inspect bird responsiveness, litter condition, and nearby drinkers/feeders.'
  },
  erratic_movement: {
    label: 'Erratic Movement',
    guidance:
      'Unusual rapid or irregular motion observed — inspect pen for environmental stressors, equipment issues, or disturbances.'
  },
  unclassified: {
    label: 'Unclassified Anomaly',
    guidance:
      'Unclassified behavioral pattern flagged by CCTV — conduct a visual pen inspection.'
  }
});

export function formatManilaTime(value) {
  if (!value) return 'Invalid timestamp';
  const out = formatInManila(value);
  return out || 'Invalid timestamp';
}
