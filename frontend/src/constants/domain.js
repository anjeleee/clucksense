import { tokens } from '../theme/tokens.js';

export const BEHAVIOR_TYPES = [
  'isolation',
  'prolonged_inactivity',
  'erratic_movement',
  'unclassified'
];

export const CHECK_STATUS_TYPES = ['new', 'checking', 'checked'];

export const CHECK_STATUS_INFO = {
  new: {
    label: 'New',
    shortLabel: 'New',
    badgeClass: 'border-warningBorder bg-warningTint text-charcoal',
    dotClass: 'bg-warning',
    description: 'Needs a teammate on shift to check the pen.'
  },
  checking: {
    label: 'Checking pen',
    shortLabel: 'Checking',
    badgeClass: 'border-alertInactivityBorder bg-alertInactivityTint text-charcoal',
    dotClass: 'bg-alertInactivity',
    description: 'A teammate is currently inspecting this area.'
  },
  checked: {
    label: 'Checked',
    shortLabel: 'Checked',
    badgeClass: 'border-rule bg-sage text-charcoal',
    dotClass: 'bg-forest',
    description: 'Pen was physically checked on shift.'
  }
};

export const POSSIBLE_ANOMALY_TEXT = 'Possible anomaly, please inspect';

export const ALERT_DISCLAIMER =
  'Alerts are warning indicators for closer physical inspection, never a diagnosis.';

/**
 * Behavioral indicator metadata in plain, farmer-friendly language.
 * Each alert behavior type has its own distinct bounding-box and indicator color
 * paired with dark Charcoal text so color is never the sole cue (WCAG 1.4.1).
 */
export const BEHAVIOR_INFO = {
  isolation: {
    label: 'Isolation',
    possibleLabel: 'Possible isolation',
    colorLabel: 'Orange box',
    badgeClass: 'bg-alertIsolationTint text-charcoal border-alertIsolationBorder',
    dotClass: 'bg-alertIsolation',
    textClass: 'text-alertIsolationText',
    markerClass: 'border-alertIsolation bg-alertIsolationTint text-alertIsolationText',
    boxStroke: tokens.colors.alertIsolation,
    boxFill: tokens.colors.alertIsolationFill,
    tintColor: tokens.colors.alertIsolationTint,
    textColor: tokens.colors.alertIsolationText,
    plainSummary: 'A bird appears separated from the main group in camera view.',
    guidance:
      'Check the flagged area of the pen to see if the bird is away from feeders, drinkers, or the rest of the flock.'
  },
  prolonged_inactivity: {
    label: 'Prolonged Inactivity',
    possibleLabel: 'Possible prolonged inactivity',
    colorLabel: 'Blue box',
    badgeClass: 'bg-alertInactivityTint text-charcoal border-alertInactivityBorder',
    dotClass: 'bg-alertInactivity',
    textClass: 'text-alertInactivityText',
    markerClass: 'border-alertInactivity bg-alertInactivityTint text-alertInactivityText',
    boxStroke: tokens.colors.alertInactivity,
    boxFill: tokens.colors.alertInactivityFill,
    tintColor: tokens.colors.alertInactivityTint,
    textColor: tokens.colors.alertInactivityText,
    plainSummary: 'A bird appears still in one spot for longer than expected.',
    guidance:
      'Inspect the bird posture, responsiveness, litter condition, and nearby drinkers or feeders.'
  },
  erratic_movement: {
    label: 'Erratic Movement',
    possibleLabel: 'Possible erratic movement',
    colorLabel: 'Red box',
    badgeClass: 'bg-alertErraticTint text-charcoal border-alertErraticBorder',
    dotClass: 'bg-alertErratic',
    textClass: 'text-alertErraticText',
    markerClass: 'border-alertErratic bg-alertErraticTint text-alertErraticText',
    boxStroke: tokens.colors.alertErratic,
    boxFill: tokens.colors.alertErraticFill,
    tintColor: tokens.colors.alertErraticTint,
    textColor: tokens.colors.alertErraticText,
    plainSummary: 'A bird shows sudden, rapid, or jagged movement across the pen floor.',
    guidance:
      'Inspect the pen for sudden noise, drafts, lighting shifts, equipment movement, or crowding.'
  },
  unclassified: {
    label: 'Unclassified',
    possibleLabel: 'Unclassified anomaly',
    colorLabel: 'Violet box',
    badgeClass: 'bg-alertUnclassifiedTint text-charcoal border-alertUnclassifiedBorder',
    dotClass: 'bg-alertUnclassified',
    textClass: 'text-alertUnclassifiedText',
    markerClass: 'border-alertUnclassified bg-alertUnclassifiedTint text-alertUnclassifiedText',
    boxStroke: tokens.colors.alertUnclassified,
    boxFill: tokens.colors.alertUnclassifiedFill,
    tintColor: tokens.colors.alertUnclassifiedTint,
    textColor: tokens.colors.alertUnclassifiedText,
    plainSummary: 'Unusual movement was detected outside the three standard patterns.',
    guidance:
      'Perform a quick visual check of the pen camera area to confirm flock conditions.'
  }
};

export const ROLE_LABELS = {
  super_admin: 'Researcher · Super Admin',
  manager: 'Farm Manager',
  staff: 'Farm Staff · View Only'
};
