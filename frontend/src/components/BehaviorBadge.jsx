import React from 'react';
import { BEHAVIOR_INFO } from '../constants/domain.js';

export function BehaviorBadge({ type, showPossible = false }) {
  const info = BEHAVIOR_INFO[type] || BEHAVIOR_INFO.unclassified;

  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${info.badgeClass}`}
    >
      <span
        className={`h-2 w-2 shrink-0 rounded-full ${info.dotClass}`}
        aria-hidden="true"
      />
      <span>{showPossible ? info.possibleLabel : info.label}</span>
    </span>
  );
}
