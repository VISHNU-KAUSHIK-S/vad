/** Runs the VAD off the main thread. Audio is loaded once, then re-analysed cheaply for each parameter change. */
import { analyze, VADError } from "./vad";
import type { VADParams } from "@/types/vad";

type In =
  | { type: "load"; samples: Float32Array; sampleRate: number }
  | { type: "analyze"; id: number; params: Partial<VADParams> };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<In>) => void) | null;
  postMessage: (msg: unknown, transfer?: Transferable[]) => void;
};

let samples: Float32Array | null = null;
let sampleRate = 0;

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === "load") {
    samples = m.samples;
    sampleRate = m.sampleRate;
    return;
  }
  try {
    if (!samples) throw new VADError("No audio loaded.");
    const result = analyze(samples, sampleRate, m.params);
    const f = result.frames;
    scope.postMessage({ id: m.id, result }, [f.times.buffer, f.energyDb.buffer, f.zcr.buffer, f.rawMask.buffer, f.mask.buffer]);
  } catch (err) {
    scope.postMessage({ id: m.id, error: err instanceof Error ? err.message : String(err) });
  }
};
