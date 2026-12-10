/**
 * Classical Voice Activity Detection — pure DSP, no DOM or React.
 *
 * Pipeline: mono → peak-normalise → 25 ms Hamming frames @ 10 ms hop →
 * short-time energy (dB) + zero-crossing rate → noise floor (10th percentile)
 * → threshold = floor + margin → energy/ZCR rule → median filter → segments.
 *
 * Time axis: frame i spans samples [i·hop, i·hop + frameLen). Its time is the
 * frame CENTRE. A frame "owns" ±hop/2 around its centre, so segment edges and
 * every chart share the same alignment.
 *
 * ZCR convention (everywhere): ZCR = (1/2N) Σ |sgn(x[n]) − sgn(x[n−1])|, with
 * sgn(0) = +1. One sign change adds 2, so ZCR = crossings / N ∈ [0, 1].
 */
import type { FrameFeatures, SpeechSegment, VADParams, VADResult } from "@/types/vad";

export const EPS = 1e-10;
/** Noise floor is never reported below this, so digital silence can't make the threshold hair-trigger. */
export const MIN_NOISE_FLOOR_DB = -80;
/** Frames with ZCR above maxZcr must exceed the threshold by this much extra to count as speech (keeps /s/, /f/, /sh/). */
export const HIGH_ZCR_BOOST_DB = 6;
export const NOISE_PERCENTILE = 10;

export const DEFAULT_PARAMS: VADParams = {
  frameMs: 25,
  hopMs: 10,
  energyMarginDb: 10,
  maxZcr: 0.25,
  smoothingFrames: 7,
};

export const PARAM_LIMITS = {
  frameMs: { min: 10, max: 50, step: 1 },
  hopMs: { min: 5, max: 20, step: 1 },
  energyMarginDb: { min: 3, max: 25, step: 0.5 },
  maxZcr: { min: 0.05, max: 0.5, step: 0.01 },
  smoothingFrames: { min: 1, max: 15, step: 1 },
} as const;

export class VADError extends Error {}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Clamp every parameter into its valid range; hop is never longer than the frame; smoothing is forced odd. */
export function sanitizeParams(p: Partial<VADParams> = {}): VADParams {
  const L = PARAM_LIMITS;
  const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);
  const frameMs = Math.round(clamp(num(p.frameMs, DEFAULT_PARAMS.frameMs), L.frameMs.min, L.frameMs.max));
  const hopMs = Math.round(clamp(num(p.hopMs, DEFAULT_PARAMS.hopMs), L.hopMs.min, L.hopMs.max));
  let smoothing = Math.round(clamp(num(p.smoothingFrames, DEFAULT_PARAMS.smoothingFrames), L.smoothingFrames.min, L.smoothingFrames.max));
  if (smoothing % 2 === 0) smoothing += 1; // median window must be odd
  return {
    frameMs,
    hopMs: Math.min(hopMs, frameMs),
    energyMarginDb: clamp(num(p.energyMarginDb, DEFAULT_PARAMS.energyMarginDb), L.energyMarginDb.min, L.energyMarginDb.max),
    maxZcr: clamp(num(p.maxZcr, DEFAULT_PARAMS.maxZcr), L.maxZcr.min, L.maxZcr.max),
    smoothingFrames: smoothing,
  };
}

const windowCache = new Map<number, Float32Array>();
export function hamming(n: number): Float32Array {
  let w = windowCache.get(n);
  if (!w) {
    w = new Float32Array(n);
    const d = Math.max(1, n - 1);
    for (let i = 0; i < n; i++) w[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / d);
    windowCache.set(n, w);
  }
  return w;
}

/** Peak-normalise to `target`. Near-silent input is returned unscaled to avoid amplifying numerical dust. */
export function normalizePeak(x: Float32Array, target = 0.95): Float32Array {
  let peak = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > peak) peak = a;
  }
  const out = new Float32Array(x.length);
  const g = peak > 1e-6 ? target / peak : 1;
  for (let i = 0; i < x.length; i++) out[i] = x[i] * g;
  return out;
}

/** Energy (dB) and ZCR of one windowed frame. `get(i)` returns the i-th raw sample of the frame. */
export function frameStats(get: (i: number) => number, win: Float32Array): { energyDb: number; zcr: number } {
  const N = win.length;
  let sum = 0;
  let cross = 0;
  let prevSign = 1;
  for (let i = 0; i < N; i++) {
    const v = get(i) * win[i];
    sum += v * v;
    const s = v >= 0 ? 1 : -1;
    if (i > 0) cross += Math.abs(s - prevSign);
    prevSign = s;
  }
  return { energyDb: 10 * Math.log10(sum / N + EPS), zcr: cross / (2 * N) };
}

/** Linear-interpolated percentile of an unsorted array (p in 0..100). */
export function percentile(values: ArrayLike<number>, p: number): number {
  const n = values.length;
  if (n === 0) return NaN;
  const s = Float64Array.from(values as ArrayLike<number>).sort();
  const r = (clamp(p, 0, 100) / 100) * (n - 1);
  const lo = Math.floor(r);
  const hi = Math.ceil(r);
  return s[lo] + (s[hi] - s[lo]) * (r - lo);
}

/** Speech rule: above threshold, and — if ZCR is high — clearly above it (preserves unvoiced fricatives). */
export function isSpeechFrame(energyDb: number, zcr: number, thresholdDb: number, maxZcr: number): boolean {
  if (energyDb <= thresholdDb) return false;
  return zcr <= maxZcr || energyDb > thresholdDb + HIGH_ZCR_BOOST_DB;
}

/** Median filter for a binary mask (window forced odd; truncated at the edges; ties keep the original value). */
export function medianFilterMask(mask: Uint8Array, window: number): Uint8Array {
  const n = mask.length;
  let w = Math.max(1, Math.round(window));
  if (w % 2 === 0) w += 1;
  if (w === 1 || n === 0) return Uint8Array.from(mask);
  const half = (w - 1) / 2;
  const prefix = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + mask[i];
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - half);
    const b = Math.min(n - 1, i + half);
    const count = b - a + 1;
    const ones = prefix[b + 1] - prefix[a];
    out[i] = ones * 2 > count ? 1 : ones * 2 < count ? 0 : mask[i];
  }
  return out;
}

export function frameCount(numSamples: number, frameLen: number, hopLen: number): number {
  if (numSamples <= 0) return 0;
  if (numSamples <= frameLen) return 1; // short clip → one zero-padded frame
  return 1 + Math.ceil((numSamples - frameLen) / hopLen); // incomplete tail → zero-padded frame
}

/** Convert a frame mask into time intervals on the shared frame-centre axis. */
export function maskToSegments(mask: Uint8Array, times: Float32Array, hopSec: number, duration: number): SpeechSegment[] {
  const segs: SpeechSegment[] = [];
  const n = mask.length;
  let i = 0;
  while (i < n) {
    if (!mask[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < n && mask[j + 1]) j++;
    const start = i === 0 ? 0 : Math.max(0, times[i] - hopSec / 2);
    const end = j === n - 1 ? duration : Math.min(duration, times[j] + hopSec / 2);
    if (end > start) segs.push({ index: segs.length + 1, start, end, duration: end - start });
    i = j + 1;
  }
  return segs;
}

/** Full offline analysis of a mono signal. */
export function analyze(samples: Float32Array, sampleRate: number, rawParams: Partial<VADParams> = {}): VADResult {
  if (!samples || samples.length === 0) throw new VADError("The audio contains no samples.");
  if (!Number.isFinite(sampleRate) || sampleRate < 1000) throw new VADError("Invalid sample rate.");

  const params = sanitizeParams(rawParams);
  const frameLen = Math.max(2, Math.round((params.frameMs * sampleRate) / 1000));
  const hopLen = Math.max(1, Math.min(frameLen, Math.round((params.hopMs * sampleRate) / 1000)));
  const duration = samples.length / sampleRate;
  const x = normalizePeak(samples);
  const win = hamming(frameLen);
  const nFrames = frameCount(x.length, frameLen, hopLen);

  const times = new Float32Array(nFrames);
  const energyDb = new Float32Array(nFrames);
  const zcr = new Float32Array(nFrames);
  for (let f = 0; f < nFrames; f++) {
    const off = f * hopLen;
    const s = frameStats((i) => (off + i < x.length ? x[off + i] : 0), win);
    times[f] = Math.min(duration, (off + frameLen / 2) / sampleRate);
    energyDb[f] = s.energyDb;
    zcr[f] = s.zcr;
  }

  const noiseFloorDb = Math.max(MIN_NOISE_FLOOR_DB, percentile(energyDb, NOISE_PERCENTILE));
  const thresholdDb = noiseFloorDb + params.energyMarginDb;

  const rawMask = new Uint8Array(nFrames);
  for (let f = 0; f < nFrames; f++) rawMask[f] = isSpeechFrame(energyDb[f], zcr[f], thresholdDb, params.maxZcr) ? 1 : 0;
  const mask = medianFilterMask(rawMask, params.smoothingFrames);

  const frames: FrameFeatures = { times, energyDb, zcr, rawMask, mask };
  const segments = maskToSegments(mask, times, hopLen / sampleRate, duration);
  return { params, sampleRate, duration, frameLength: frameLen, hopLength: hopLen, frames, noiseFloorDb, thresholdDb, highZcrBoostDb: HIGH_ZCR_BOOST_DB, segments };
}

/* ------------------------------------------------------------------ */
/* Streaming (live) variant — same features, rule and smoothing, but    */
/* the noise floor is a rolling 10th percentile and smoothing is causal. */
/* ------------------------------------------------------------------ */

export interface LiveFrame {
  energyDb: number;
  zcr: number;
  speech: boolean;
  noiseFloorDb: number;
  thresholdDb: number;
  calibrating: boolean;
}

export const LIVE_HISTORY_SECONDS = 5;
export const LIVE_WARMUP_FRAMES = 30;

export class StreamingVAD {
  private p: VADParams;
  private frameLen = 0;
  private hopLen = 0;
  private win: Float32Array = new Float32Array(0);
  private ring: Float32Array = new Float32Array(0);
  private written = 0;
  private energyHist: number[] = [];
  private maxHist = 0;
  private decisions: number[] = [];
  private noiseFloorDb = MIN_NOISE_FLOOR_DB;
  private framesSinceFloor = 0;
  private prevSpeech = false;
  frameCountTotal = 0;
  speechFrames = 0;
  segmentCount = 0;

  constructor(private sampleRate: number, params: Partial<VADParams> = {}) {
    this.p = sanitizeParams(params);
    this.configure();
  }

  get params(): VADParams {
    return this.p;
  }
  get hopSeconds(): number {
    return this.hopLen / this.sampleRate;
  }
  get speechSeconds(): number {
    return this.speechFrames * this.hopSeconds;
  }
  get nonSpeechSeconds(): number {
    return (this.frameCountTotal - this.speechFrames) * this.hopSeconds;
  }

  private configure() {
    this.frameLen = Math.max(2, Math.round((this.p.frameMs * this.sampleRate) / 1000));
    this.hopLen = Math.max(1, Math.min(this.frameLen, Math.round((this.p.hopMs * this.sampleRate) / 1000)));
    this.win = hamming(this.frameLen);
    this.ring = new Float32Array(this.frameLen);
    this.written = 0;
    this.maxHist = Math.round((LIVE_HISTORY_SECONDS * this.sampleRate) / this.hopLen);
    this.energyHist = [];
    this.decisions = [];
    this.framesSinceFloor = 0;
  }

  /** Change parameters on the fly. Frame/hop changes restart the buffers; totals are kept. */
  setParams(params: Partial<VADParams>) {
    const next = sanitizeParams(params);
    const geometryChanged = next.frameMs !== this.p.frameMs || next.hopMs !== this.p.hopMs;
    this.p = next;
    if (geometryChanged) this.configure();
  }

  /** Feed any number of samples; returns one LiveFrame per completed hop. */
  push(block: Float32Array): LiveFrame[] {
    const out: LiveFrame[] = [];
    const N = this.frameLen;
    for (let k = 0; k < block.length; k++) {
      this.ring[this.written % N] = block[k];
      this.written++;
      if (this.written >= N && (this.written - N) % this.hopLen === 0) {
        const start = this.written - N;
        const { energyDb, zcr } = frameStats((i) => this.ring[(start + i) % N], this.win);
        out.push(this.decide(energyDb, zcr));
      }
    }
    return out;
  }

  private decide(energyDb: number, zcr: number): LiveFrame {
    this.energyHist.push(energyDb);
    if (this.energyHist.length > this.maxHist) this.energyHist.shift();
    if (this.framesSinceFloor === 0 || ++this.framesSinceFloor >= 10) {
      this.noiseFloorDb = Math.max(MIN_NOISE_FLOOR_DB, percentile(this.energyHist, NOISE_PERCENTILE));
      this.framesSinceFloor = 1;
    }
    const thresholdDb = this.noiseFloorDb + this.p.energyMarginDb;
    const calibrating = this.energyHist.length < LIVE_WARMUP_FRAMES;
    const raw = !calibrating && isSpeechFrame(energyDb, zcr, thresholdDb, this.p.maxZcr) ? 1 : 0;

    this.decisions.push(raw);
    if (this.decisions.length > this.p.smoothingFrames) this.decisions.shift();
    const ones = this.decisions.reduce((a, b) => a + b, 0);
    const n = this.decisions.length;
    const speech = ones * 2 > n ? true : ones * 2 < n ? false : raw === 1;

    this.frameCountTotal++;
    if (speech) this.speechFrames++;
    if (speech && !this.prevSpeech) this.segmentCount++;
    this.prevSpeech = speech;
    return { energyDb, zcr, speech, noiseFloorDb: this.noiseFloorDb, thresholdDb, calibrating };
  }

  reset() {
    this.configure();
    this.frameCountTotal = 0;
    this.speechFrames = 0;
    this.segmentCount = 0;
    this.prevSpeech = false;
    this.noiseFloorDb = MIN_NOISE_FLOOR_DB;
  }
}
