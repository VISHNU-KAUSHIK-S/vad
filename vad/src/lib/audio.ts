/** Browser-side audio helpers: decoding, mono down-mix, WAV validation. */
import type { AudioSource } from "@/types/vad";

export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;

export class AudioError extends Error {}

/** Average all channels into one. */
export function toMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  if (channels.length === 1) return Float32Array.from(channels[0]);
  const n = channels[0].length;
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i] += ch[i];
  const g = 1 / channels.length;
  for (let i = 0; i < n; i++) out[i] *= g;
  return out;
}

/** True when the bytes begin with a RIFF/WAVE header. */
export function hasWavHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  return tag(0) === "RIFF" && tag(8) === "WAVE";
}

/** Sample rate declared in a WAV `fmt ` chunk, or null if it can't be found. */
export function readWavSampleRate(bytes: Uint8Array): number | null {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 12;
  while (off + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
    const size = dv.getUint32(off + 4, true);
    if (id === "fmt ") return off + 16 <= bytes.length ? dv.getUint32(off + 12, true) : null;
    off += 8 + size + (size & 1);
  }
  return null;
}

type AudioContextCtor = typeof AudioContext;
export function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext ?? null;
}

/**
 * Decode any browser-supported container to mono Float32.
 * decodeAudioData resamples to the context's rate, so the context is created at the file's own
 * rate (`sampleRate`) to keep the signal untouched; if the browser refuses that rate it falls back to its default.
 */
export async function decodeToMono(data: ArrayBuffer, sampleRate?: number): Promise<{ samples: Float32Array; sampleRate: number }> {
  const Ctor = getAudioContextCtor();
  if (!Ctor) throw new AudioError("Web Audio API is not supported in this browser.");
  let ctx: AudioContext;
  try {
    ctx = sampleRate ? new Ctor({ sampleRate }) : new Ctor();
  } catch {
    ctx = new Ctor();
  }
  try {
    const buf = await ctx.decodeAudioData(data);
    const channels: Float32Array[] = [];
    for (let c = 0; c < buf.numberOfChannels; c++) channels.push(buf.getChannelData(c));
    return { samples: toMono(channels), sampleRate: buf.sampleRate };
  } catch {
    throw new AudioError("The audio could not be decoded. The file may be corrupt or use an unsupported encoding.");
  } finally {
    ctx.close().catch(() => undefined);
  }
}

function build(name: string, samples: Float32Array, sampleRate: number, blob: Blob, origin: AudioSource["origin"]): AudioSource {
  return { name, samples, sampleRate, duration: samples.length / sampleRate, url: URL.createObjectURL(blob), origin };
}

export async function loadWavFile(file: File): Promise<AudioSource> {
  const looksWav = /\.wav$/i.test(file.name) || /^audio\/(x-)?wave?$/i.test(file.type);
  if (!looksWav) throw new AudioError("Unsupported file type. Please choose a .wav file.");
  if (file.size === 0) throw new AudioError("The file is empty.");
  if (file.size > MAX_UPLOAD_BYTES) throw new AudioError("The file is too large (limit 200 MB).");
  const data = await file.arrayBuffer();
  if (!hasWavHeader(new Uint8Array(data, 0, Math.min(12, data.byteLength)))) {
    throw new AudioError("This file is not a valid WAV file (missing RIFF/WAVE header).");
  }
  const { samples, sampleRate } = await decodeToMono(data.slice(0), readWavSampleRate(new Uint8Array(data)) ?? undefined);
  if (samples.length === 0) throw new AudioError("The WAV file contains no audio samples.");
  return build(file.name, samples, sampleRate, new Blob([data], { type: "audio/wav" }), "upload");
}

export async function loadRecording(blob: Blob, name = "Recording"): Promise<AudioSource> {
  if (blob.size === 0) throw new AudioError("The recording is empty. Record for at least a moment and try again.");
  const { samples, sampleRate } = await decodeToMono(await blob.arrayBuffer(), /opus/i.test(blob.type) ? 48000 : undefined);
  if (samples.length === 0) throw new AudioError("The recording is empty. Record for at least a moment and try again.");
  return build(name, samples, sampleRate, blob, "recording");
}

export function micErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name;
  if (typeof window !== "undefined" && !window.isSecureContext) return "Microphone access needs a secure context (HTTPS or localhost).";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone permission was denied. Allow access in your browser's site settings and try again.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No microphone was found on this device.";
    case "NotReadableError":
    case "AbortError":
      return "The microphone is in use by another application or could not be started.";
    default:
      return "Could not access the microphone.";
  }
}

export const MIC_CONSTRAINTS: MediaStreamConstraints = {
  // Raw signal: browser DSP would distort the energy/ZCR features the detector relies on.
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
};
