import type { FrameFeatures } from "@/types/vad";

export interface SeriesPoint {
  t: number;
  energy: number;
  zcr: number;
}

function lowerBound(a: Float32Array, v: number): number {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Frames within [start, end], reduced to at most ~maxPoints by keeping bucket maxima (peaks stay visible). */
export function sliceFrames(frames: FrameFeatures, start: number, end: number, maxPoints = 1200): SeriesPoint[] {
  const n = frames.times.length;
  const i0 = Math.max(0, lowerBound(frames.times, start) - 1);
  const i1 = Math.min(n, lowerBound(frames.times, end) + 1);
  const count = i1 - i0;
  if (count <= 0) return [];
  const k = Math.max(1, Math.ceil(count / maxPoints));
  const out: SeriesPoint[] = [];
  for (let i = i0; i < i1; i += k) {
    const e = Math.min(i1, i + k);
    let eMax = -Infinity;
    let zMax = -Infinity;
    for (let j = i; j < e; j++) {
      if (frames.energyDb[j] > eMax) eMax = frames.energyDb[j];
      if (frames.zcr[j] > zMax) zMax = frames.zcr[j];
    }
    out.push({ t: (frames.times[i] + frames.times[e - 1]) / 2, energy: eMax, zcr: zMax });
  }
  return out;
}
