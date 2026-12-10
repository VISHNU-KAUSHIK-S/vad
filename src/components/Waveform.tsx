"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import type { SpeechSegment } from "@/types/vad";
import { COLORS, PLOT_LEFT, PLOT_RIGHT } from "@/lib/theme";
import { clampView, panView, ticks, zoomView, type View } from "@/lib/viewport";
import { Button } from "./ui";

const BLOCK = 256;

function buildPeaks(x: Float32Array) {
  const nb = Math.ceil(x.length / BLOCK);
  const mn = new Float32Array(nb);
  const mx = new Float32Array(nb);
  for (let b = 0; b < nb; b++) {
    let lo = Infinity;
    let hi = -Infinity;
    const end = Math.min(x.length, (b + 1) * BLOCK);
    for (let i = b * BLOCK; i < end; i++) {
      if (x[i] < lo) lo = x[i];
      if (x[i] > hi) hi = x[i];
    }
    mn[b] = lo;
    mx[b] = hi;
  }
  return { mn, mx };
}

const AMP_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2];

interface Props {
  samples: Float32Array;
  sampleRate: number;
  duration: number;
  segments: SpeechSegment[];
  view: View;
  onViewChange: (v: View) => void;
  height?: number;
}

export function Waveform({ samples, sampleRate, duration, segments, view, onViewChange, height = 240 }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const drag = useRef<{ x: number; start: number } | null>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const peaks = useMemo(() => buildPeaks(samples), [samples]);
  const yMax = useMemo(() => {
    let p = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > p) p = a;
    }
    return AMP_STEPS.find((s) => s >= p * 1.02) ?? Math.max(1, p);
  }, [samples]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Ctrl/⌘+wheel (and trackpad pinch) zooms about the cursor; horizontal wheel pans.
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      const v = viewRef.current;
      const plotW = c.clientWidth - PLOT_LEFT - PLOT_RIGHT;
      if (plotW <= 0) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const x = e.clientX - c.getBoundingClientRect().left - PLOT_LEFT;
        const anchor = v.start + (Math.min(Math.max(x, 0), plotW) / plotW) * (v.end - v.start);
        onViewChange(zoomView(v, Math.exp(e.deltaY * 0.0025), anchor, duration));
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        onViewChange(panView(v, (e.deltaX / plotW) * (v.end - v.start), duration));
      }
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
  }, [duration, onViewChange]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || width < 120) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const g = c.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, height);

    const top = 8;
    const bottom = 28;
    const plotW = width - PLOT_LEFT - PLOT_RIGHT;
    const plotH = height - top - bottom;
    const span = view.end - view.start;
    const xOf = (t: number) => PLOT_LEFT + ((t - view.start) / span) * plotW;
    const yOf = (a: number) => top + plotH / 2 - (a / yMax) * (plotH / 2);

    g.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    g.fillStyle = COLORS.mute;
    g.strokeStyle = COLORS.grid;
    g.lineWidth = 1;

    // amplitude grid
    g.textAlign = "right";
    g.textBaseline = "middle";
    for (const a of [-yMax, -yMax / 2, 0, yMax / 2, yMax]) {
      const y = Math.round(yOf(a)) + 0.5;
      g.beginPath();
      g.moveTo(PLOT_LEFT, y);
      g.lineTo(PLOT_LEFT + plotW, y);
      g.stroke();
      g.fillText(a === 0 ? "0" : a.toFixed(yMax < 0.1 ? 3 : 2), PLOT_LEFT - 8, y);
    }
    // time grid
    g.textAlign = "center";
    g.textBaseline = "top";
    const step = ticks(view.start, view.end, Math.max(3, Math.floor(plotW / 90)));
    const dec = step.length > 1 ? Math.max(0, Math.min(3, -Math.floor(Math.log10(step[1] - step[0])))) : 1;
    for (const t of step) {
      const x = Math.round(xOf(t)) + 0.5;
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x, top + plotH);
      g.stroke();
      g.fillText(t.toFixed(dec), x, top + plotH + 6);
    }
    g.fillText("Time (s)", PLOT_LEFT + plotW / 2, top + plotH + 17);
    g.save();
    g.translate(11, top + plotH / 2);
    g.rotate(-Math.PI / 2);
    g.textBaseline = "middle";
    g.fillText("Amplitude", 0, 0);
    g.restore();

    // per-pixel min/max
    const cols = Math.floor(plotW);
    const mn = new Float32Array(cols);
    const mx = new Float32Array(cols);
    const spp = (span * sampleRate) / plotW;
    for (let x = 0; x < cols; x++) {
      const i0 = Math.max(0, Math.floor((view.start + (x / plotW) * span) * sampleRate) - 1);
      const i1 = Math.min(samples.length, Math.max(i0 + 2, Math.ceil((view.start + ((x + 1) / plotW) * span) * sampleRate)));
      let lo = Infinity;
      let hi = -Infinity;
      if (spp > BLOCK * 2) {
        const b1 = Math.min(peaks.mn.length, Math.ceil(i1 / BLOCK));
        for (let b = Math.floor(i0 / BLOCK); b < b1; b++) {
          if (peaks.mn[b] < lo) lo = peaks.mn[b];
          if (peaks.mx[b] > hi) hi = peaks.mx[b];
        }
      } else {
        for (let i = i0; i < i1; i++) {
          const v = samples[i];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
      mn[x] = lo === Infinity ? 0 : lo;
      mx[x] = hi === -Infinity ? 0 : hi;
    }
    const stroke = (color: string, alpha: number) => {
      g.strokeStyle = color;
      g.globalAlpha = alpha;
      g.lineWidth = 1;
      g.beginPath();
      for (let x = 0; x < cols; x++) {
        const y0 = yOf(mx[x]);
        const y1 = Math.max(yOf(mn[x]), y0 + 1);
        g.moveTo(PLOT_LEFT + x + 0.5, y0);
        g.lineTo(PLOT_LEFT + x + 0.5, y1);
      }
      g.stroke();
      g.globalAlpha = 1;
    };

    const visible = segments.filter((s) => s.end > view.start && s.start < view.end);
    // speech background tint
    g.fillStyle = "rgba(52,211,153,0.12)";
    for (const s of visible) {
      const x0 = Math.max(PLOT_LEFT, xOf(s.start));
      const x1 = Math.min(PLOT_LEFT + plotW, xOf(s.end));
      g.fillRect(x0, top, Math.max(1, x1 - x0), plotH);
    }
    stroke(COLORS.signal, 0.75);
    // speech waveform in green
    for (const s of visible) {
      const x0 = Math.max(PLOT_LEFT, xOf(s.start));
      const x1 = Math.min(PLOT_LEFT + plotW, xOf(s.end));
      g.save();
      g.beginPath();
      g.rect(x0, top, Math.max(1, x1 - x0), plotH);
      g.clip();
      stroke(COLORS.speech, 1);
      g.restore();
      g.fillStyle = COLORS.speech;
      g.fillRect(x0, top, Math.max(1, x1 - x0), 2);
    }

    if (hover !== null && hover >= view.start && hover <= view.end) {
      const x = Math.round(xOf(hover)) + 0.5;
      g.strokeStyle = "rgba(232,237,247,0.45)";
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x, top + plotH);
      g.stroke();
    }
  }, [samples, sampleRate, segments, view, width, height, hover, peaks, yMax]);

  const timeAt = (clientX: number) => {
    const c = canvas.current!;
    const plotW = c.clientWidth - PLOT_LEFT - PLOT_RIGHT;
    const x = clientX - c.getBoundingClientRect().left - PLOT_LEFT;
    return view.start + (Math.min(Math.max(x, 0), plotW) / plotW) * (view.end - view.start);
  };

  const hoverSeg = hover !== null ? segments.find((s) => hover >= s.start && hover <= s.end) : undefined;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="h-5 font-mono text-xs text-mute" aria-live="off">
          {hover !== null ? (
            <>
              t = <span className="text-ink">{hover.toFixed(3)} s</span> ·{" "}
              {hoverSeg ? <span className="text-speech">speech (segment {hoverSeg.index})</span> : <span>non-speech</span>}
            </>
          ) : (
            <span>Drag to pan · Ctrl/⌘+scroll to zoom · double-click to reset</span>
          )}
        </div>
        <ViewportControls view={view} duration={duration} onChange={onViewChange} />
      </div>
      <div ref={wrap} className="w-full select-none">
        <canvas
          ref={canvas}
          role="img"
          aria-label="Audio waveform with detected speech regions highlighted in green"
          style={{ width: "100%", height, touchAction: "pan-y", cursor: drag.current ? "grabbing" : "crosshair" }}
          onPointerDown={(e) => {
            (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, start: view.start };
          }}
          onPointerMove={(e) => {
            setHover(timeAt(e.clientX));
            const d = drag.current;
            if (!d) return;
            const plotW = (e.target as HTMLCanvasElement).clientWidth - PLOT_LEFT - PLOT_RIGHT;
            const span = view.end - view.start;
            const start = d.start - ((e.clientX - d.x) / plotW) * span;
            onViewChange(clampView({ start, end: start + span }, duration));
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onPointerLeave={() => setHover(null)}
          onDoubleClick={() => onViewChange({ start: 0, end: duration })}
        />
      </div>
      {view.end - view.start < duration - 1e-6 && (
        <input
          type="range"
          aria-label="Scroll waveform"
          className="mt-2 w-full"
          min={0}
          max={Math.max(0.001, duration - (view.end - view.start))}
          step={(view.end - view.start) / 200}
          value={view.start}
          onChange={(e) => onViewChange(clampView({ start: +e.target.value, end: +e.target.value + (view.end - view.start) }, duration))}
        />
      )}
    </div>
  );
}

export function ViewportControls({ view, duration, onChange }: { view: View; duration: number; onChange: (v: View) => void }) {
  const mid = (view.start + view.end) / 2;
  const zoomed = view.end - view.start < duration - 1e-6;
  return (
    <div className="flex items-center gap-1">
      <span className="mr-1 font-mono text-xs text-mute">{(duration / (view.end - view.start)).toFixed(1)}×</span>
      <Button variant="ghost" className="!p-1.5" aria-label="Zoom in" onClick={() => onChange(zoomView(view, 0.5, mid, duration))}>
        <ZoomIn className="h-4 w-4" />
      </Button>
      <Button variant="ghost" className="!p-1.5" aria-label="Zoom out" onClick={() => onChange(zoomView(view, 2, mid, duration))}>
        <ZoomOut className="h-4 w-4" />
      </Button>
      <Button variant="ghost" className="!p-1.5" aria-label="Reset zoom" disabled={!zoomed} onClick={() => onChange({ start: 0, end: duration })}>
        <Maximize2 className="h-4 w-4" />
      </Button>
    </div>
  );
}
