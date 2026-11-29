import React from 'react';

const SIZE_MAP = {
  sm: { px: 32, boxClass: 'h-8 w-8 p-0.5 rounded-[8px]' },
  md: { px: 40, boxClass: 'h-10 w-10 p-0.5 rounded-[8px]' },
  lg: { px: 48, boxClass: 'h-12 w-12 p-1 rounded-[10px]' },
  xl: { px: 56, boxClass: 'h-14 w-14 p-1 rounded-[10px]' }
};

/**
 * Renders `/brand/logo.jpg` exactly as provided: never redrawn, recolored,
 * stretched, or filtered, with a clean hairline frame and clear space around it.
 */
export function BrandMark({
  size = 'md',
  priority = false,
  lazy = false,
  decorative = true,
  alt = 'CluckSense logo',
  className = ''
}) {
  const spec = SIZE_MAP[size] || SIZE_MAP.md;

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border border-rule bg-card ${spec.boxClass} ${className}`}
    >
      <img
        src="/brand/logo.jpg"
        alt={decorative ? '' : alt}
        width={spec.px}
        height={spec.px}
        {...(priority ? { fetchpriority: 'high' } : {})}
        {...(lazy && !priority ? { loading: 'lazy' } : {})}
        decoding="async"
        className="aspect-square h-full w-full object-contain"
      />
    </span>
  );
}

/**
 * Editorial CluckSense wordmark: lowercase `clucksense*` with `sense` in brand green
 * and `*` in warm soft orange. Screen readers announce "CluckSense".
 */
export function BrandWordmark({ tone = 'light', className = 'text-xl' }) {
  const baseColor = tone === 'dark' ? 'text-card' : 'text-charcoal';
  const senseColor = tone === 'dark' ? 'text-brandBright' : 'text-forest';

  return (
    <span
      aria-label="CluckSense"
      className={`inline-flex items-baseline whitespace-nowrap font-display font-extrabold leading-none tracking-[-0.035em] ${className}`}
    >
      <span aria-hidden="true" className={baseColor}>
        cluck
      </span>
      <span aria-hidden="true" className={senseColor}>
        sense
      </span>
      <span aria-hidden="true" className="ml-[1px] text-warning">
        *
      </span>
    </span>
  );
}
