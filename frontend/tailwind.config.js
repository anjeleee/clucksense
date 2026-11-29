import { tokens } from './src/theme/tokens.js';

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Core CluckSense Palette
        forest: tokens.colors.forest,
        brandBright: tokens.colors.brandBright,
        deepGreen: tokens.colors.deepGreen,
        sage: tokens.colors.sage,
        sageSoft: tokens.colors.sageSoft,
        ivory: tokens.colors.ivory,
        cream: tokens.colors.cream,
        card: tokens.colors.card,
        charcoal: tokens.colors.charcoal,
        muted: tokens.colors.muted,
        subtle: tokens.colors.subtle,
        warning: tokens.colors.warning,
        warningText: tokens.colors.warningText,
        warningTint: tokens.colors.warningTint,
        warningBorder: tokens.colors.warningBorder,
        critical: tokens.colors.critical,
        criticalTint: tokens.colors.criticalTint,
        powder: tokens.colors.powder,

        // Per-behavior distinct bounding box & badge colors
        alertIsolation: tokens.colors.alertIsolation,
        alertIsolationText: tokens.colors.alertIsolationText,
        alertIsolationTint: tokens.colors.alertIsolationTint,
        alertIsolationBorder: tokens.colors.alertIsolationBorder,
        alertInactivity: tokens.colors.alertInactivity,
        alertInactivityText: tokens.colors.alertInactivityText,
        alertInactivityTint: tokens.colors.alertInactivityTint,
        alertInactivityBorder: tokens.colors.alertInactivityBorder,
        alertErratic: tokens.colors.alertErratic,
        alertErraticText: tokens.colors.alertErraticText,
        alertErraticTint: tokens.colors.alertErraticTint,
        alertErraticBorder: tokens.colors.alertErraticBorder,
        alertUnclassified: tokens.colors.alertUnclassified,
        alertUnclassifiedText: tokens.colors.alertUnclassifiedText,
        alertUnclassifiedTint: tokens.colors.alertUnclassifiedTint,
        alertUnclassifiedBorder: tokens.colors.alertUnclassifiedBorder,

        // Editorial Bento Accent Slab & Mobile Dock
        bentoAlertBg: tokens.colors.bentoAlertBg,
        bentoAlertText: tokens.colors.bentoAlertText,
        bentoAlertMuted: tokens.colors.bentoAlertMuted,
        bentoAlertBorder: tokens.colors.bentoAlertBorder,
        dockSurface: tokens.colors.dockSurface,
        dockBorder: tokens.colors.dockBorder,
        dockActivePill: tokens.colors.dockActivePill,
        dockIcon: tokens.colors.dockIcon,
        dockIconActive: tokens.colors.dockIconActive,
        dockBadge: tokens.colors.dockBadge,

        rule: tokens.colors.rule,
        ruleStrong: tokens.colors.ruleStrong,
        gridLine: tokens.colors.gridLine,
        gridMajor: tokens.colors.gridMajor,
        glassSurface: tokens.colors.glassSurface,
        glassBorder: tokens.colors.glassBorder,
        backdrop: tokens.colors.backdrop,
        hoverWash: tokens.colors.hoverWash,
        videoScrim: tokens.colors.videoScrim,
        videoTagBg: tokens.colors.videoTagBg,
        videoBorder: tokens.colors.videoBorder,
        boxGreenFill: tokens.colors.boxGreenFill,
        boxOrangeFill: tokens.colors.boxOrangeFill,
        macClose: tokens.colors.macClose,
        macMinimize: tokens.colors.macMinimize,
        macMaximize: tokens.colors.macMaximize,
        inkGridLine: tokens.colors.inkGridLine,
        inkRule: tokens.colors.inkRule,
        inkMuted: tokens.colors.inkMuted,
        darkSageGlow: tokens.colors.darkSageGlow,
        washSage: tokens.colors.washSage,
        washSageLight: tokens.colors.washSageLight,
        washPowder: tokens.colors.washPowder,
        washWarning: tokens.colors.washWarning,

        // Backward-compatible semantic aliases
        paper: tokens.colors.paper,
        ink: tokens.colors.ink,
        brand: tokens.colors.brand,
        emerald: tokens.colors.emerald,
        emeraldOk: tokens.colors.forest,
        amber: tokens.colors.amber,
        amberWarn: tokens.colors.warningText,
        slateNeutral: tokens.colors.subtle,
        mint: tokens.colors.mint,
        tintMint: tokens.colors.sage,
        peach: tokens.colors.peach,
        tintPeach: tokens.colors.warningTint,
        tintButter: tokens.colors.warningTint,
        tintSlate: tokens.colors.powder,
        hairline: tokens.colors.rule,
        inputBorder: tokens.colors.inputBorder
      },
      fontFamily: {
        sans: tokens.fonts.sans,
        display: tokens.fonts.display,
        mono: tokens.fonts.mono
      },
      borderRadius: {
        sm: tokens.radii.sm,
        md: tokens.radii.md,
        card: tokens.radii.card,
        window: tokens.radii.window
      },
      boxShadow: {
        card: tokens.shadows.card,
        floating: tokens.shadows.floating,
        window: tokens.shadows.window,
        popover: tokens.shadows.popover,
        dock: tokens.shadows.dock
      }
    }
  },
  plugins: []
};
