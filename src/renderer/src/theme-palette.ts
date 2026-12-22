import type { AppThemePalette } from "@brewbot/contracts/app-appearance";

function clear(color: string, percent: number): string {
  return `color-mix(in srgb, ${color} ${percent}%, transparent)`;
}

function mix(color: string, other: string, percent: number): string {
  return `color-mix(in srgb, ${color}, ${other} ${percent}%)`;
}

function paletteTokens({ scheme, colors }: AppThemePalette): Record<string, string> {
  const raised = scheme === "light" ? mix(colors.canvas, "#ffffff", 70) : colors.surface;
  const tabsBar = scheme === "light" ? mix(colors.canvas, colors.surface, 30) : colors.surface;
  return {
    "--brewbot-bg-canvas": colors.canvas,
    "--brewbot-bg-canvas-clear": clear(colors.canvas, 0),
    "--brewbot-bg-frame": colors.frame,
    "--brewbot-bg-sidebar": colors.sidebar,
    "--brewbot-bg-native-sidebar": colors.sidebar,
    "--brewbot-bg-sheet": raised,
    "--brewbot-bg-sheet-inset": colors.frame,
    "--brewbot-bg-grouped": raised,
    "--brewbot-bg-surface": raised,
    "--brewbot-bg-surface-raised": mix(raised, colors.text, 3),
    "--brewbot-bg-control": raised,
    "--brewbot-bg-control-hover": mix(raised, colors.text, 4),
    "--brewbot-bg-control-active": mix(raised, colors.text, 8),
    "--brewbot-tabs-bar-bg": tabsBar,
    "--brewbot-tabs-pill-bg": scheme === "light" ? raised : mix(colors.surface, colors.text, 8),
    "--brewbot-marketplace-detail-bg": colors.frame,
    "--brewbot-bg-overlay": clear(colors.canvas, 92),
    "--brewbot-bg-glass": clear(raised, 76),
    "--brewbot-scroll-edge-overlay": clear(colors.canvas, 72),

    "--brewbot-border": clear(colors.border, 35),
    "--brewbot-border-strong": clear(colors.border, 50),
    "--brewbot-border-grouped": colors.border,
    "--brewbot-dialog-ring": clear(colors.border, 70),
    "--brewbot-image-outline": clear(colors.border, 60),
    "--brewbot-hover": clear(colors.text, 5),

    "--brewbot-text-primary": colors.text,
    "--brewbot-text-secondary": mix(colors.text, colors.textMuted, 25),
    "--brewbot-text-muted": colors.textMuted,
    "--brewbot-text-dim": mix(colors.textMuted, colors.canvas, 30),
    "--brewbot-text-placeholder": colors.textMuted,
    "--brewbot-text-readable": colors.textMuted,
    "--brewbot-text-grouped-secondary": colors.textMuted,
    "--brewbot-settings-text-muted": colors.textMuted,

    "--brewbot-surface-light": colors.text,
    "--brewbot-text-on-light": colors.canvas,
    "--brewbot-text-muted-on-light": clear(colors.canvas, 64),
    "--brewbot-text-dim-on-light": clear(colors.canvas, 40),
    "--brewbot-border-on-light": clear(colors.canvas, 16),

    "--brewbot-accent": colors.accent,
    "--brewbot-accent-hover": mix(colors.accent, colors.text, 15),
    "--brewbot-accent-text": colors.accent,
    "--brewbot-accent-soft": clear(colors.accent, 16),
    "--brewbot-accent-strong": clear(colors.accent, 34),
    "--brewbot-text-on-accent": colors.accentForeground,

    "--brewbot-success": colors.success,
    "--brewbot-success-text": colors.success,
    "--brewbot-success-soft": clear(colors.success, 14),
    "--brewbot-success-wash": clear(colors.success, 6),
    "--brewbot-warning": colors.warning,
    "--brewbot-warning-text": colors.warning,
    "--brewbot-warning-soft": clear(colors.warning, 14),
    "--brewbot-danger": colors.danger,
    "--brewbot-danger-hover": mix(colors.danger, colors.text, 15),
    "--brewbot-danger-text": colors.danger,
    "--brewbot-danger-soft": clear(colors.danger, 14),
    "--brewbot-danger-soft-hover": clear(colors.danger, 22),
    "--brewbot-danger-focus": clear(colors.danger, 36),
    "--brewbot-danger-border": clear(colors.danger, 45),
  };
}

let applied: string[] = [];

export function applyThemePalette(palette: AppThemePalette | null): void {
  const style = document.documentElement.style;
  for (const name of applied) style.removeProperty(name);
  applied = [];
  if (palette === null) return;
  for (const [name, value] of Object.entries(paletteTokens(palette))) {
    style.setProperty(name, value);
    applied.push(name);
  }
}
