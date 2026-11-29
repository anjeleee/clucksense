/**
 * CluckSense Design System Tokens - Single Source of Truth
 * Visual identity: Warm organic editorial ag-tech + minimalist scientific visualization + calm farmer usability.
 * Consumed by `tailwind.config.js`, `index.css`, inline SVG diagrams, and Recharts components.
 * Do NOT hard-code hex or rgb/rgba color values anywhere else in `frontend/src/`.
 */
export const tokens = {
  colors: {
    // Core Warm Organic Agricultural Palette
    forest: '#087B58', // Deep forest green primary brand color (5.25:1 on #FFFFFF)
    brandBright: '#58B67A', // Crisp organic green for brand accents on dark charcoal surfaces (6.4:1 on #20251F)
    deepGreen: '#145A43', // Dark green hover & deep editorial emphasis (8.13:1 on #FFFFFF)
    sage: '#DCEBE1', // Soft sage secondary accent & normal flock surface tint
    sageSoft: '#EEF5F0', // Whisper-soft sage wash
    ivory: '#F8F5EF', // Warm ivory primary background
    cream: '#F1EDE4', // Warm cream secondary alternating bands & organic surfaces
    card: '#FFFFFF', // Clean white focal surfaces
    charcoal: '#20251F', // Organic dark charcoal primary typography & dark feature band (15.4:1 on #FFFFFF)
    muted: '#575A53', // Secondary body typography (WCAG AA 6.45:1 on white, 5.92:1 on warm ivory)
    subtle: '#777970', // Exact muted gray for decorative strokes, chart axes, secondary icons

    // Semantic Alert & Indicator Colors
    warning: '#E87825', // Warm orange for general warnings & Isolation bounding box
    warningText: '#A64B11', // High-contrast WCAG AA warning text on ivory/white (5.58:1 on white)
    warningTint: '#FCF1E8', // Warm soft orange wash behind dark charcoal text
    warningBorder: 'rgba(232, 120, 37, 0.44)',
    critical: '#C0362C', // Critical alert red (5.54:1 on white)
    criticalTint: '#FDECEB', // Soft critical red tint behind dark charcoal text
    powder: '#E8EEF0', // Calm neutral-info tint behind dark charcoal text

    // Distinct Per-Behavior Bounding Box & Badge Colors (every alert type has its own box color)
    alertIsolation: '#E87825', // Orange bounding box: Isolation
    alertIsolationText: '#A64B11',
    alertIsolationTint: '#FCF1E8',
    alertIsolationBorder: 'rgba(232, 120, 37, 0.44)',
    alertIsolationFill: 'rgba(232, 120, 37, 0.22)',

    alertInactivity: '#2563EB', // Cobalt Blue bounding box: Prolonged Inactivity
    alertInactivityText: '#1D4ED8',
    alertInactivityTint: '#EFF6FF',
    alertInactivityBorder: 'rgba(37, 99, 235, 0.36)',
    alertInactivityFill: 'rgba(37, 99, 235, 0.18)',

    alertErratic: '#DC2626', // Crimson Red bounding box: Erratic Movement
    alertErraticText: '#B91C1C',
    alertErraticTint: '#FEF2F2',
    alertErraticBorder: 'rgba(220, 38, 38, 0.36)',
    alertErraticFill: 'rgba(220, 38, 38, 0.18)',

    alertUnclassified: '#7C3AED', // Violet bounding box: Unclassified
    alertUnclassifiedText: '#6D28D9',
    alertUnclassifiedTint: '#F5F3FF',
    alertUnclassifiedBorder: 'rgba(124, 58, 237, 0.36)',
    alertUnclassifiedFill: 'rgba(124, 58, 237, 0.18)',

    // Editorial Bento Accent Slab (bold modern alert emphasis block)
    bentoAlertBg: '#D95D24',
    bentoAlertText: '#FFFFFF',
    bentoAlertMuted: 'rgba(255, 255, 255, 0.86)',
    bentoAlertBorder: 'rgba(255, 255, 255, 0.22)',

    // Floating Pure White Mobile Bottom Dock Tokens
    dockSurface: '#FFFFFF',
    dockBorder: 'rgba(32, 37, 31, 0.14)',
    dockActivePill: '#DCEBE1',
    dockIcon: '#575A53',
    dockIconActive: '#087B58',
    dockBadge: '#DC2626',

    // Delicate Organic Hairlines, Subtle Technical Plot Lines & Floating Glass
    rule: 'rgba(32, 37, 31, 0.10)',
    ruleStrong: 'rgba(32, 37, 31, 0.20)',
    gridLine: 'rgba(32, 37, 31, 0.036)',
    gridMajor: 'rgba(32, 37, 31, 0.065)',
    glassSurface: 'rgba(248, 245, 239, 0.86)',
    glassBorder: 'rgba(32, 37, 31, 0.085)',
    backdrop: 'rgba(32, 37, 31, 0.48)',
    hoverWash: 'rgba(8, 123, 88, 0.06)',

    // Video & Vision Marker Tokens
    videoScrim: 'rgba(32, 37, 31, 0.72)',
    videoTagBg: 'rgba(32, 37, 31, 0.86)',
    videoBorder: 'rgba(255, 255, 255, 0.18)',
    boxGreenFill: 'rgba(8, 123, 88, 0.14)',
    boxOrangeFill: 'rgba(232, 120, 37, 0.24)',
    macClose: '#E57368',
    macMinimize: '#E8B858',
    macMaximize: '#58B67A',

    // Dark Charcoal Editorial Band Tokens
    inkGridLine: 'rgba(248, 245, 239, 0.05)',
    inkRule: 'rgba(248, 245, 239, 0.16)',
    inkMuted: '#D2D5CE',
    darkSageGlow: 'rgba(8, 123, 88, 0.16)',

    // Ultra-subtle Organic Ambient Washes (low opacity, warm & calm)
    washSage: 'rgba(220, 235, 225, 0.56)',
    washSageLight: 'rgba(241, 237, 228, 0.78)',
    washPowder: 'rgba(232, 238, 240, 0.44)',
    washWarning: 'rgba(252, 241, 232, 0.55)',

    // Backward-compatible semantic aliases
    paper: '#F8F5EF',
    ink: '#20251F',
    brand: '#087B58',
    emerald: '#087B58',
    amber: '#A64B11',
    mint: '#DCEBE1',
    peach: '#FCF1E8',
    inputBorder: 'rgba(32, 37, 31, 0.22)'
  },
  fonts: {
    display: [
      '"Plus Jakarta Sans"',
      '"DM Sans"',
      'system-ui',
      '-apple-system',
      'sans-serif'
    ],
    sans: [
      '"DM Sans"',
      'system-ui',
      '-apple-system',
      'BlinkMacSystemFont',
      '"Segoe UI"',
      'sans-serif'
    ],
    mono: [
      '"IBM Plex Mono"',
      'ui-monospace',
      '"Cascadia Code"',
      '"SFMono-Regular"',
      'Consolas',
      'monospace'
    ]
  },
  radii: {
    sm: '8px',
    md: '10px',
    card: '16px',
    window: '22px'
  },
  shadows: {
    card: '0 1px 2px rgba(32, 37, 31, 0.03), 0 6px 20px rgba(32, 37, 31, 0.035)',
    floating: '0 10px 30px rgba(32, 37, 31, 0.075), 0 2px 6px rgba(32, 37, 31, 0.035)',
    window: '0 22px 54px rgba(32, 37, 31, 0.095), 0 6px 18px rgba(32, 37, 31, 0.04)',
    popover: '0 16px 38px rgba(32, 37, 31, 0.12), 0 2px 8px rgba(32, 37, 31, 0.04)',
    dock: '0 10px 28px rgba(32, 37, 31, 0.14), 0 2px 8px rgba(32, 37, 31, 0.08)'
  }
};
