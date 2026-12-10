/**
 * Algorithm tests on synthetic audio with known speech-like bursts + background noise.
 * Run: npm test            (add --fixtures <dir> to also write WAV files for manual UI testing)
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  analyze, frameStats, hamming, medianFilterMask, percentile, StreamingVAD, sanitizeParams,
  isSpeechFrame, DEFAULT_PARAMS, VADError,
} from "../src/lib/vad";
import { computeStatistics } from "../src/lib/statistics";
import { toMono } from "../src/lib/audio";

let failed = 0;
let passed = 0;
function ok(cond: boolean, msg: string) {
  if (cond) { passed++; console.log(`  ✓ ${msg}`); } else { failed++; console.log(`  ✗ ${msg}`); }
}
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

/** Ground truth: [start, end] seconds. Segment C starts with an unvoiced fricative (high ZCR). */
const TRUTH: [number, number][] = [[1.0, 2.5], [4.0, 4.8], [6.5, 8.5]];
const FRICATIVE: [number, number] = [6.5, 7.2];

function synth(sr: number, seconds = 10, noiseSigma = 0.005, seed = 7): Float32Array {
  const r = rng(seed);
  const n = Math.round(seconds * sr);
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = noiseSigma * gauss(r);
  const voiced = (t0: number, t1: number, f0: number, amp: number) => {
    for (let i = Math.floor(t0 * sr); i < Math.min(n, Math.floor(t1 * sr)); i++) {
      const t = i / sr;
      const env = 0.75 + 0.25 * Math.sin(2 * Math.PI * 4 * t); // syllabic modulation
      let v = 0;
      for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * f0 * h * t) / h;
      x[i] += amp * env * v * 0.6;
    }
  };
  voiced(1.0, 2.5, 120, 0.4);
  voiced(4.0, 4.8, 180, 0.4);
  // unvoiced fricative: differenced white noise (ZCR ≈ 0.67)
  let prev = 0;
  for (let i = Math.floor(FRICATIVE[0] * sr); i < Math.floor(FRICATIVE[1] * sr); i++) {
    const w = 0.08 * gauss(r);
    x[i] += w - prev; prev = w;
  }
  voiced(FRICATIVE[1], 8.5, 140, 0.4);
  return x;
}

function wav(path: string, ch: Float32Array[], sr: number) {
  const n = ch[0].length, nc = ch.length;
  const buf = Buffer.alloc(44 + n * nc * 2);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + n * nc * 2, 4); buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(nc, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * nc * 2, 28); buf.writeUInt16LE(nc * 2, 32); buf.writeUInt16LE(16, 34);
  buf.write("data", 36); buf.writeUInt32LE(n * nc * 2, 40);
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < nc; c++) {
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, ch[c][i])) * 32767), o); o += 2;
  }
  writeFileSync(path, buf);
}

function matches(segs: { start: number; end: number }[], tol: number) {
  return segs.length === TRUTH.length && TRUTH.every(([s, e], i) => near(segs[i].start, s, tol) && near(segs[i].end, e, tol));
}

const SR = 16000;
const sig = synth(SR);

console.log("Primitives");
{
  const win = new Float32Array(400).fill(1);
  const c = frameStats(() => 0.5, win);
  ok(near(c.energyDb, 10 * Math.log10(0.25), 0.01), "energy of constant 0.5 = −6.02 dB");
  ok(c.zcr === 0, "ZCR of DC = 0");
  const sr = 16000, f = 1000;
  const s = frameStats((i) => Math.sin((2 * Math.PI * f * i) / sr + 0.3), win);
  ok(near(s.zcr, (2 * f) / sr, 0.01), `ZCR of 1 kHz sine ≈ ${(2 * f / sr).toFixed(3)} (got ${s.zcr.toFixed(3)})`);
  const alt = frameStats((i) => (i % 2 ? 1 : -1), win);
  ok(near(alt.zcr, 1, 0.01), "ZCR of alternating signal ≈ 1");
  ok(frameStats(() => 0, win).energyDb < -99, "digital silence does not produce −∞ (epsilon works)");
  ok(near(hamming(5)[0], 0.08, 1e-6) && near(hamming(5)[2], 1, 1e-6), "Hamming window endpoints/peak");
  ok(near(percentile([1, 2, 3, 4, 5], 10), 1.4, 1e-9), "10th percentile (interpolated)");
  const m = medianFilterMask(Uint8Array.from([0, 0, 1, 0, 0, 0, 1, 1, 1, 0, 1, 1, 1]), 3);
  ok(Array.from(m).join("") === "0000001111111", `median filter removes blips & fills gaps (${Array.from(m).join("")})`);
  ok(medianFilterMask(Uint8Array.from([0, 1, 0]), 1).join("") === "010", "window 1 = identity");
  ok(isSpeechFrame(-20, 0.6, -40, 0.25) === true, "high-ZCR frame far above threshold is kept (fricative)");
  ok(isSpeechFrame(-37, 0.6, -40, 0.25) === false, "high-ZCR frame barely above threshold is rejected (noise)");
  ok(isSpeechFrame(-37, 0.1, -40, 0.25) === true, "low-ZCR frame barely above threshold is accepted");
  const sp = sanitizeParams({ frameMs: 999, hopMs: -4, energyMarginDb: NaN, smoothingFrames: 6, maxZcr: 5 });
  ok(sp.frameMs === 50 && sp.hopMs === 5 && sp.energyMarginDb === 10 && sp.smoothingFrames === 7 && sp.maxZcr === 0.5, "invalid parameters are clamped / defaulted / forced odd");
  ok(sanitizeParams({ frameMs: 10, hopMs: 20 }).hopMs === 10, "hop never exceeds frame");
  const mono = toMono([Float32Array.from([1, 0, -1]), Float32Array.from([0, 1, 1])]);
  ok(mono[0] === 0.5 && mono[1] === 0.5 && mono[2] === 0, "stereo → mono averages channels");
}

console.log("Synthetic speech (16 kHz, defaults)");
const res = analyze(sig, SR);
{
  console.log("    segments:", res.segments.map((s) => `${s.start.toFixed(2)}–${s.end.toFixed(2)}`).join(", "));
  console.log(`    noise floor ${res.noiseFloorDb.toFixed(1)} dB, threshold ${res.thresholdDb.toFixed(1)} dB`);
  ok(res.segments.length === 3, "finds exactly 3 speech segments");
  ok(matches(res.segments, 0.08), "segment boundaries within ±80 ms of ground truth");
  ok(res.segments[2].start < FRICATIVE[0] + 0.12, "unvoiced fricative at the start of segment 3 is preserved");
  // Naive rule that rejects every high-ZCR frame would lose the fricative:
  let naiveFric = 0, fricFrames = 0;
  for (let f = 0; f < res.frames.times.length; f++) {
    const t = res.frames.times[f];
    if (t > FRICATIVE[0] + 0.05 && t < FRICATIVE[1] - 0.05) {
      fricFrames++;
      if (res.frames.energyDb[f] > res.thresholdDb && res.frames.zcr[f] <= res.params.maxZcr) naiveFric++;
    }
  }
  ok(naiveFric < fricFrames * 0.1, `fricative frames have high ZCR (a hard ZCR gate would drop ${fricFrames - naiveFric}/${fricFrames})`);
  const st = computeStatistics(res.duration, res.segments);
  ok(near(st.speechDuration + st.nonSpeechDuration, st.totalDuration, 1e-9), "speech + non-speech = total");
  const truthSpeech = TRUTH.reduce((a, [s, e]) => a + (e - s), 0);
  ok(near(st.speechDuration, truthSpeech, 0.2), `speech duration ${st.speechDuration.toFixed(2)} s ≈ truth ${truthSpeech.toFixed(2)} s`);
  ok(near(st.speechPercentage, (st.speechDuration / st.totalDuration) * 100, 1e-9) && st.longestSegment >= st.averageSegment, "percentage / longest / average consistent");
  const maskSec = res.frames.mask.reduce((a, b) => a + b, 0) * (res.hopLength / SR);
  ok(near(maskSec, st.speechDuration, 0.02), "segment durations agree with the frame mask");
  ok(res.frames.times.length === res.frames.energyDb.length && res.frames.zcr.length === res.frames.mask.length, "all series share one frame axis");
  ok(res.frames.times[res.frames.times.length - 1] <= res.duration + 1e-6, "frame times stay inside the clip");
}

console.log("Other signals");
{
  const r = rng(3);
  const n = new Float32Array(5 * SR);
  for (let i = 0; i < n.length; i++) n[i] = 0.01 * gauss(r);
  ok(analyze(n, SR).segments.length === 0, "stationary noise only → no speech");
  ok(analyze(new Float32Array(SR), SR).segments.length === 0, "digital silence → no speech");
  const tone = new Float32Array(2 * SR);
  for (let i = 0; i < tone.length; i++) tone[i] = 0.3 * Math.sin((2 * Math.PI * 200 * i) / SR);
  const tr = analyze(tone, SR);
  ok(tr.segments.length <= 1, "does not crash on pure tone");
  const short = analyze(Float32Array.from([0.1, -0.2, 0.3, 0.1, -0.1]), SR);
  ok(short.frames.times.length === 1 && Number.isFinite(short.frames.energyDb[0]), "clip shorter than one frame → one padded frame");
  const odd = analyze(sig.subarray(0, 4003), SR);
  ok(odd.frames.times.length === 1 + Math.ceil((4003 - 400) / 160), "incomplete final frame is zero-padded and counted");
  let threw = false;
  try { analyze(new Float32Array(0), SR); } catch (e) { threw = e instanceof VADError; }
  ok(threw, "empty audio → VADError");
  threw = false;
  try { analyze(sig, NaN); } catch (e) { threw = e instanceof VADError; }
  ok(threw, "invalid sample rate → VADError");
  const loud = Float32Array.from(sig, (v) => v * 0.02);
  ok(matches(analyze(loud, SR).segments, 0.08), "very quiet recording gives the same result (safe normalisation)");
}

console.log("Sample rates");
for (const sr of [8000, 22050, 44100, 48000]) {
  const r = analyze(synth(sr), sr);
  ok(matches(r.segments, 0.1), `${sr} Hz → 3 segments within ±100 ms`);
}

console.log("Parameter sensitivity");
{
  const dur = (m: number) => computeStatistics(10, analyze(sig, SR, { energyMarginDb: m }).segments).speechDuration;
  const d3 = dur(3), d10 = dur(10), d25 = dur(25);
  ok(d3 >= d10 && d10 >= d25, `higher energy margin never adds speech (3 dB: ${d3.toFixed(2)}, 10 dB: ${d10.toFixed(2)}, 25 dB: ${d25.toFixed(2)})`);
  for (const [f, h] of [[10, 5], [25, 10], [50, 20], [20, 20]] as const) {
    const r = analyze(sig, SR, { frameMs: f, hopMs: h });
    ok(matches(r.segments, 0.12), `frame ${f} ms / hop ${h} ms → boundaries within ±120 ms`);
  }
  const a = analyze(sig, SR, { smoothingFrames: 1 }).segments.length;
  const b = analyze(sig, SR, { smoothingFrames: 15 }).segments.length;
  ok(b <= a, `more smoothing never fragments (${a} → ${b} segments)`);
  ok(analyze(sig, SR, { frameMs: 999, hopMs: 0 }).segments.length >= 1, "out-of-range parameters are sanitised");
}

console.log("Streaming (live) detector");
{
  const vad = new StreamingVAD(SR, DEFAULT_PARAMS);
  const timeline: boolean[] = [];
  for (let o = 0; o < sig.length; o += 128) {
    for (const f of vad.push(sig.subarray(o, o + 128))) timeline.push(f.speech);
  }
  const hop = vad.hopSeconds;
  const state = (t: number) => timeline[Math.min(timeline.length - 1, Math.floor(t / hop))];
  ok(vad.segmentCount === 3, `counts 3 speech segments (got ${vad.segmentCount})`);
  ok(state(1.5) && state(4.4) && state(7.8) && state(7.0), "speech frames flagged inside each burst (incl. fricative)");
  ok(!state(0.8) && !state(3.5) && !state(5.5) && !state(9.5), "non-speech flagged in the gaps");
  ok(near(vad.speechSeconds + vad.nonSpeechSeconds, timeline.length * hop, 1e-6), "accumulated durations add up");
  ok(near(vad.speechSeconds, 4.3, 0.4), `accumulated speech ≈ 4.3 s (got ${vad.speechSeconds.toFixed(2)})`);
  vad.reset();
  ok(vad.segmentCount === 0 && vad.speechSeconds === 0, "reset clears counters");
  vad.setParams({ frameMs: 40, hopMs: 20 });
  ok(vad.push(sig.subarray(0, 4000)).length > 0, "geometry change mid-stream keeps working");
}

const fx = process.argv.indexOf("--fixtures");
if (fx > 0) {
  const dir = process.argv[fx + 1];
  mkdirSync(dir, { recursive: true });
  wav(join(dir, "speech-mono-16k.wav"), [sig], 16000);
  const s44 = synth(44100);
  wav(join(dir, "speech-stereo-44k.wav"), [s44, Float32Array.from(s44, (v) => v * 0.7)], 44100);
  wav(join(dir, "very-short.wav"), [sig.subarray(0, 120)], 16000);
  wav(join(dir, "fake-mic.wav"), [Float32Array.from(sig.subarray(0, 9 * SR), (v) => v * 1)], 16000);
  writeFileSync(join(dir, "not-audio.wav"), "this is not a wav file");
  writeFileSync(join(dir, "notes.txt"), "hello");
  console.log(`\nFixtures written to ${dir}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
