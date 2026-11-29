import React from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle, Loader2 } from 'lucide-react';

/**
 * Editorial DATUM-inspired page header with optional mono section eyebrow,
 * clear Syne/DM Sans title, plain-English description, and right action slot.
 */
export function PageHeader({ eyebrow, title, subtitle, actions }) {
  return (
    <div className="flex flex-col gap-3 border-b border-rule pb-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1">
        {eyebrow && (
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-forest">
            {eyebrow}
          </p>
        )}
        <h1 className="font-display text-2xl font-bold tracking-tight text-charcoal sm:text-3xl">
          {title}
        </h1>
        {subtitle && <p className="text-sm leading-relaxed text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

/**
 * Accessible status pill pairing icon/dot + high-contrast text label (never color alone).
 */
export function StatusBadge({ tone = 'neutral', icon: CustomIcon, pulse = false, children }) {
  const styles = {
    ok: 'border-rule bg-sage text-charcoal',
    warning: 'border-warningBorder bg-warningTint text-charcoal',
    critical: 'border-rule bg-criticalTint text-charcoal',
    info: 'border-rule bg-powder text-charcoal',
    neutral: 'border-rule bg-ivory text-charcoal'
  };

  const iconColors = {
    ok: 'text-forest',
    warning: 'text-warningText',
    critical: 'text-critical',
    info: 'text-charcoal',
    neutral: 'text-muted'
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
        styles[tone] || styles.neutral
      }`}
    >
      {pulse ? (
        <span
          className={`cs-live-pulse h-2 w-2 shrink-0 rounded-full ${
            tone === 'warning' ? 'bg-warning' : 'bg-forest'
          }`}
          aria-hidden="true"
        />
      ) : CustomIcon ? (
        <CustomIcon
          className={`h-3.5 w-3.5 shrink-0 ${iconColors[tone] || iconColors.neutral}`}
          aria-hidden="true"
        />
      ) : null}
      <span>{children}</span>
    </span>
  );
}

/**
 * Glanceable farmer-friendly KPI metric card with clear label, mono value, and context.
 */
export function MetricCard({ label, value, caption, icon: Icon, tone = 'default', badge }) {
  const iconBg =
    tone === 'warning'
      ? 'bg-warningTint text-warningText border-warningBorder'
      : tone === 'ok'
        ? 'bg-sage text-forest border-rule'
        : 'bg-ivory text-forest border-rule';

  return (
    <div className="cs-card flex flex-col justify-between gap-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-semibold text-muted">{label}</span>
        {Icon && (
          <span
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border ${iconBg}`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-baseline gap-2.5">
        <div
          className={`font-mono text-3xl font-semibold tracking-tight sm:text-4xl ${
            tone === 'warning' ? 'text-warningText' : 'text-charcoal'
          }`}
        >
          {value}
        </div>
        {badge}
      </div>

      {caption && <p className="text-xs leading-snug text-muted">{caption}</p>}
    </div>
  );
}

/**
 * Accessible inline feedback banner for success, warning, critical errors, or info.
 */
export function InlineNotice({ tone = 'info', children, action }) {
  const map = {
    success: {
      role: 'status',
      classes: 'border-rule bg-sage text-charcoal',
      dotClass: 'bg-forest'
    },
    warning: {
      role: 'status',
      classes: 'border-warningBorder bg-warningTint text-charcoal',
      dotClass: 'bg-warning'
    },
    error: {
      role: 'alert',
      classes: 'border-rule bg-criticalTint text-charcoal',
      dotClass: 'bg-critical'
    },
    info: {
      role: 'status',
      classes: 'border-rule bg-powder text-charcoal',
      dotClass: 'bg-forest'
    }
  };

  const spec = map[tone] || map.info;

  return (
    <div
      role={spec.role}
      className={`flex flex-wrap items-start justify-between gap-3 rounded-[12px] border px-4 py-3 text-sm font-medium ${spec.classes}`}
    >
      <div className="flex items-start gap-2.5">
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${spec.dotClass}`} aria-hidden="true" />
        <div className="leading-snug">{children}</div>
      </div>
      {action}
    </div>
  );
}

export function LoadingCard({ message = 'Loading...' }) {
  return (
    <div
      role="status"
      className="cs-card flex flex-col items-center justify-center gap-3 p-10 text-center text-sm font-medium text-muted"
    >
      <Loader2 className="h-6 w-6 text-forest" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, body, action }) {
  return (
    <div className="cs-card flex flex-col items-center justify-center gap-2.5 p-10 text-center">
      {Icon && (
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-[12px] border border-rule bg-ivory">
          <Icon className="h-6 w-6 text-muted" aria-hidden="true" />
        </span>
      )}
      <h2 className="text-base font-bold text-charcoal">{title}</h2>
      {body && <p className="max-w-md text-sm leading-relaxed text-muted">{body}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
