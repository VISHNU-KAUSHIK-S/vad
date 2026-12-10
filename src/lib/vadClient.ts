import { analyze } from "./vad";
import type { VADParams, VADResult } from "@/types/vad";

interface Pending {
  resolve: (r: VADResult) => void;
  reject: (e: Error) => void;
  params: Partial<VADParams>;
}

/** Main-thread facade over the VAD worker, with automatic fallback to in-thread processing. */
export class VADRunner {
  loadedFor: unknown = null;
  private worker: Worker | null = null;
  private pending = new Map<number, Pending>();
  private seq = 0;
  private local: { samples: Float32Array; sampleRate: number } | null = null;

  constructor() {
    if (typeof Worker === "undefined") return;
    try {
      const w = new Worker(new URL("./vad.worker.ts", import.meta.url), { type: "module" });
      w.onmessage = (e: MessageEvent<{ id: number; result?: VADResult; error?: string }>) => {
        const p = this.pending.get(e.data.id);
        if (!p) return;
        this.pending.delete(e.data.id);
        if (e.data.result) p.resolve(e.data.result);
        else p.reject(new Error(e.data.error ?? "Analysis failed."));
      };
      w.onerror = () => this.failover();
      this.worker = w;
    } catch {
      this.worker = null;
    }
  }

  load(key: unknown, samples: Float32Array, sampleRate: number) {
    this.loadedFor = key;
    this.local = { samples, sampleRate };
    if (this.worker) {
      const copy = samples.slice();
      this.worker.postMessage({ type: "load", samples: copy, sampleRate }, [copy.buffer]);
    }
  }

  analyze(params: Partial<VADParams>): Promise<VADResult> {
    return new Promise((resolve, reject) => {
      if (!this.local) return reject(new Error("No audio loaded."));
      if (!this.worker) return this.runLocal({ resolve, reject, params });
      const id = ++this.seq;
      this.pending.set(id, { resolve, reject, params });
      this.worker.postMessage({ type: "analyze", id, params });
    });
  }

  private runLocal(p: Pending) {
    setTimeout(() => {
      try {
        p.resolve(analyze(this.local!.samples, this.local!.sampleRate, p.params));
      } catch (e) {
        p.reject(e instanceof Error ? e : new Error(String(e)));
      }
    }, 0);
  }

  private failover() {
    this.worker?.terminate();
    this.worker = null;
    const jobs = [...this.pending.values()];
    this.pending.clear();
    jobs.forEach((p) => this.runLocal(p));
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.pending.forEach((p) => p.reject(new Error("Cancelled.")));
    this.pending.clear();
  }
}
