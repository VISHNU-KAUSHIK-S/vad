export const COLORS = {
  bg: "#0a0f1e",
  panel: "#0f1629",
  line: "#1f2a44",
  grid: "rgba(133,146,173,0.14)",
  ink: "#e8edf7",
  mute: "#8592ad",
  speech: "#34d399",
  signal: "#60a5fa",
  warn: "#fbbf24",
  danger: "#f87171",
} as const;

/** Shared plot gutters so canvas and Recharts plots line up on the same time axis. */
export const PLOT_LEFT = 56;
export const PLOT_RIGHT = 16;
