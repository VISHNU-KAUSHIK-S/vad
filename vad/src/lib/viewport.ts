export interface View {
  start: number;
  end: number;
}

export const MIN_SPAN = 0.05;

export function clampView(v: View, duration: number): View {
  const minSpan = Math.min(MIN_SPAN, duration);
  let span = Math.min(Math.max(v.end - v.start, minSpan), duration);
  let start = Math.min(Math.max(v.start, 0), duration - span);
  if (!Number.isFinite(start) || !Number.isFinite(span)) return { start: 0, end: duration };
  return { start, end: start + span };
}

export function zoomView(v: View, factor: number, anchor: number, duration: number): View {
  const span = v.end - v.start;
  const a = Math.min(Math.max(anchor, v.start), v.end);
  const frac = span > 0 ? (a - v.start) / span : 0.5;
  const ns = span * factor;
  return clampView({ start: a - frac * ns, end: a + (1 - frac) * ns }, duration);
}

export function panView(v: View, dt: number, duration: number): View {
  return clampView({ start: v.start + dt, end: v.end + dt }, duration);
}

/** "Nice" tick step giving roughly `target` ticks across `span`. */
export function niceStep(span: number, target = 8): number {
  const raw = span / target;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * pow;
}

export function ticks(start: number, end: number, target = 8): number[] {
  const step = niceStep(end - start, target);
  const out: number[] = [];
  for (let t = Math.ceil(start / step) * step; t <= end + 1e-9; t += step) out.push(Math.round(t / step) * step);
  return out;
}
