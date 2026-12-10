"use client";
import { useEffect, useRef, type MutableRefObject } from "react";
import { COLORS, PLOT_LEFT, PLOT_RIGHT } from "@/lib/theme";
import type { LiveViz, Ring } from "@/hooks/useLiveVAD";
import { TRACE_FRAMES } from "@/hooks/useLiveVAD";

/** Runs `draw` every animation frame while `active`, once more when it stops, and on resize. */
function useCanvasLoop(active: boolean, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    let raf = 0;
    const paint = () => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      const g = c.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      drawRef.current(g, w, h);
    };
    const loop = () => {
      paint();
      if (active) raf = requestAnimationFrame(loop);
    };
    loop();
    const ro = new ResizeObserver(paint);
    ro.observe(c);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [active]);
  return canvas;
}

const FONT = "11px ui-monospace, SFMono-Regular, Menlo, monospace";

export function LiveWaveform({ viz, active, height = 140 }: { viz: MutableRefObject<LiveViz>; active: boolean; height?: number }) {
  const scale = useRef(0.1);
  const canvas = useCanvasLoop(active, (g, w, h) => {
    const v = viz.current;
    const ring = v.wave;
    const top = 6;
    const plotH = h - top - 6;
    const plotW = w - PLOT_LEFT - PLOT_RIGHT;
    const mid = top + plotH / 2;
    const n = ring.n;

    // auto gain follows the recent peak
    let peak = 0;
    const cols = Math.max(1, Math.floor(plotW));
    const mn = new Float32Array(cols);
    const mx = new Float32Array(cols);
    for (let x = 0; x < cols; x++) {
      const i0 = Math.floor((x / cols) * n);
      const i1 = Math.max(i0 + 1, Math.floor(((x + 1) / cols) * n));
      let lo = 0;
      let hi = 0;
      for (let i = i0; i < i1 && i < n; i++) {
        const s = ring.at(i);
        if (s < lo) lo = s;
        if (s > hi) hi = s;
      }
      mn[x] = lo;
      mx[x] = hi;
      peak = Math.max(peak, -lo, hi);
    }
    scale.current += (Math.max(0.05, peak * 1.15) - scale.current) * 0.1;
    const ys = plotH / 2 / scale.current;

    g.font = FONT;
    g.fillStyle = COLORS.mute;
    g.strokeStyle = COLORS.grid;
    g.textAlign = "right";
    g.textBaseline = "middle";
    for (const f of [-1, 0, 1]) {
      const y = Math.round(mid - f * (plotH / 2)) + 0.5;
      g.beginPath();
      g.moveTo(PLOT_LEFT, y);
      g.lineTo(PLOT_LEFT + plotW, y);
      g.stroke();
      g.fillText((f * scale.current).toFixed(2), PLOT_LEFT - 8, y);
    }
    const speaking = v.speech.n > 0 && v.speech.at(v.speech.n - 1) === 1 && active;
    g.strokeStyle = speaking ? COLORS.speech : COLORS.signal;
    g.beginPath();
    for (let x = 0; x < cols; x++) {
      g.moveTo(PLOT_LEFT + x + 0.5, mid - mx[x] * ys);
      g.lineTo(PLOT_LEFT + x + 0.5, Math.max(mid - mn[x] * ys, mid - mx[x] * ys + 1));
    }
    g.stroke();
  });
  return <canvas ref={canvas} role="img" aria-label="Live microphone waveform, last 3 seconds" style={{ width: "100%", height }} />;
}

interface TraceProps {
  viz: MutableRefObject<LiveViz>;
  active: boolean;
  kind: "energy" | "zcr";
  maxZcr: number;
  height?: number;
}

export function LiveTrace({ viz, active, kind, maxZcr, height = 130 }: TraceProps) {
  const canvas = useCanvasLoop(active, (g, w, h) => {
    const v = viz.current;
    const top = 6;
    const plotH = h - top - 6;
    const plotW = w - PLOT_LEFT - PLOT_RIGHT;
    const [lo, hi] = kind === "energy" ? [-90, 0] : [0, 0.6];
    const yOf = (val: number) => top + plotH - ((Math.min(hi, Math.max(lo, val)) - lo) / (hi - lo)) * plotH;
    const series: Ring = kind === "energy" ? v.energy : v.zcr;
    const n = series.n;
    const xOf = (i: number) => PLOT_LEFT + ((i + TRACE_FRAMES - n) / (TRACE_FRAMES - 1)) * plotW;

    g.font = FONT;
    g.fillStyle = COLORS.mute;
    g.strokeStyle = COLORS.grid;
    g.textAlign = "right";
    g.textBaseline = "middle";
    const labels = kind === "energy" ? [-90, -60, -30, 0] : [0, 0.2, 0.4, 0.6];
    for (const val of labels) {
      const y = Math.round(yOf(val)) + 0.5;
      g.beginPath();
      g.moveTo(PLOT_LEFT, y);
      g.lineTo(PLOT_LEFT + plotW, y);
      g.stroke();
      g.fillText(kind === "energy" ? `${val}` : val.toFixed(1), PLOT_LEFT - 8, y);
    }
    if (n < 2) return;

    // speech shading
    g.fillStyle = "rgba(52,211,153,0.14)";
    const colW = plotW / (TRACE_FRAMES - 1);
    for (let i = 0; i < n; i++) if (v.speech.at(i) === 1) g.fillRect(xOf(i) - colW / 2, top, colW + 0.5, plotH);

    const line = (get: (i: number) => number, color: string, dash: number[] = []) => {
      g.strokeStyle = color;
      g.lineWidth = 1.5;
      g.setLineDash(dash);
      g.beginPath();
      for (let i = 0; i < n; i++) (i ? g.lineTo : g.moveTo).call(g, xOf(i), yOf(get(i)));
      g.stroke();
      g.setLineDash([]);
      g.lineWidth = 1;
    };
    if (kind === "energy") {
      line((i) => v.floor.at(i), COLORS.mute, [4, 4]);
      line((i) => v.threshold.at(i), COLORS.warn, [6, 3]);
    } else {
      g.strokeStyle = COLORS.warn;
      g.setLineDash([6, 3]);
      g.beginPath();
      g.moveTo(PLOT_LEFT, yOf(maxZcr));
      g.lineTo(PLOT_LEFT + plotW, yOf(maxZcr));
      g.stroke();
      g.setLineDash([]);
    }
    line((i) => series.at(i), COLORS.signal);
  });
  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={kind === "energy" ? "Live short-time energy in dB with noise floor and threshold" : "Live zero-crossing rate"}
      style={{ width: "100%", height }}
    />
  );
}
