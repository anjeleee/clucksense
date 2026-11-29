import React from 'react';
import { ALERT_DISCLAIMER } from '../constants/domain.js';

export function WarningBanner({ compact = false }) {
  return (
    <div
      role="note"
      aria-label="Inspection disclaimer"
      className={`flex items-center gap-3 rounded-[12px] border border-warningBorder bg-warningTint text-charcoal ${
        compact ? 'px-3.5 py-2.5 text-xs' : 'px-4 py-3 text-sm'
      }`}
    >
      <span className="h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
      <p className="font-medium leading-snug">{ALERT_DISCLAIMER}</p>
    </div>
  );
}
