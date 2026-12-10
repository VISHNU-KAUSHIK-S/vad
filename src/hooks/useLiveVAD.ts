"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { getAudioContextCtor, micErrorMessage, MIC_CONSTRAINTS } from "@/lib/audio";
import { StreamingVAD } from "@/lib/vad";
import type { VADParams } from "@/types/vad";

export type LiveStatus = "idle" | "starting" | "listening";

/** Fixed-capacity float ring buffer; `at(i)` indexes oldest → newest. */
export class Ring {
  buf: Float32Array;
  n = 0;
  private w = 0;
  constructor(public cap: number) {
    this.buf = new Float32Array(cap);
  }
  push(v: number) {
    this.buf[this.w] = v;
    this.w = (this.w + 1) % this.cap;
    if (this.n < this.cap) this.n++;
  }
  pushMany(a: Float32Array) {
    for (let i = 0; i < a.length; i++) this.push(a[i]);
  }
  at(i: number): number {
    return this.buf[(this.w - this.n + i + this.cap) % this.cap];
  }
  clear() {
    this.n = 0;
    this.w = 0;
  }
}

export interface LiveViz {
  sampleRate: number;
  wave: Ring;
  energy: Ring;
  zcr: Ring;
  threshold: Ring;
  floor: Ring;
  speech: Ring;
}

export interface LiveSnapshot {
  speech: boolean;
  calibrating: boolean;
  energyDb: number;
  zcr: number;
  noiseFloorDb: number;
  thresholdDb: number;
  speechSec: number;
  nonSpeechSec: number;
  segments: number;
}

const EMPTY: LiveSnapshot = { speech: false, calibrating: false, energyDb: -100, zcr: 0, noiseFloorDb: -80, thresholdDb: -70, speechSec: 0, nonSpeechSec: 0, segments: 0 };
export const TRACE_FRAMES = 500;
export const WAVE_SECONDS = 3;

interface Runtime {
  ctx: AudioContext;
  stream: MediaStream;
  src: MediaStreamAudioSourceNode;
  node: AudioWorkletNode | ScriptProcessorNode;
  mute: GainNode;
  vad: StreamingVAD;
  raf: number;
}

export function useLiveVAD(params: VADParams) {
  const [status, setStatus] = useState<LiveStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [snap, setSnap] = useState<LiveSnapshot>(EMPTY);
  const [engine, setEngine] = useState<"worklet" | "script-processor" | null>(null);

  const viz = useRef<LiveViz>({
    sampleRate: 48000,
    wave: new Ring(1),
    energy: new Ring(TRACE_FRAMES),
    zcr: new Ring(TRACE_FRAMES),
    threshold: new Ring(TRACE_FRAMES),
    floor: new Ring(TRACE_FRAMES),
    speech: new Ring(TRACE_FRAMES),
  });
  const rt = useRef<Runtime | null>(null);
  const last = useRef<LiveSnapshot>(EMPTY);
  const alive = useRef(true);
  const busy = useRef(false);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const takeSnapshot = useCallback(() => {
    const r = rt.current;
    if (!r) return;
    setSnap({ ...last.current, speechSec: r.vad.speechSeconds, nonSpeechSec: r.vad.nonSpeechSeconds, segments: r.vad.segmentCount });
  }, []);

  const teardown = useCallback(() => {
    const r = rt.current;
    rt.current = null;
    if (!r) return;
    cancelAnimationFrame(r.raf);
    try {
      if ("onaudioprocess" in r.node) r.node.onaudioprocess = null;
      else r.node.port.onmessage = null;
      r.node.disconnect();
      r.src.disconnect();
      r.mute.disconnect();
    } catch {
      /* already disconnected */
    }
    r.stream.getTracks().forEach((t) => t.stop()); // releases the microphone
    r.ctx.close().catch(() => undefined);
  }, []);

  const stop = useCallback(() => {
    const r = rt.current;
    if (r) {
      setSnap((s) => ({ ...s, speech: false, calibrating: false, speechSec: r.vad.speechSeconds, nonSpeechSec: r.vad.nonSpeechSeconds, segments: r.vad.segmentCount }));
    }
    teardown();
    setStatus("idle");
  }, [teardown]);

  const start = useCallback(async () => {
    if (busy.current || rt.current) return;
    busy.current = true;
    setError(null);
    const Ctor = getAudioContextCtor();
    if (!navigator.mediaDevices?.getUserMedia || !Ctor) {
      setError(window.isSecureContext ? "Live capture is not supported in this browser." : "Microphone access needs a secure context (HTTPS or localhost).");
      busy.current = false;
      return;
    }
    setStatus("starting");
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
      if (!alive.current) throw new Error("unmounted");
      ctx = new Ctor({ latencyHint: "interactive" });
      if (ctx.state === "suspended") await ctx.resume();
      const sr = ctx.sampleRate;

      const vad = new StreamingVAD(sr, paramsRef.current);
      const v = viz.current;
      v.sampleRate = sr;
      v.wave = new Ring(Math.round(sr * WAVE_SECONDS));
      [v.energy, v.zcr, v.threshold, v.floor, v.speech].forEach((r) => r.clear());
      last.current = EMPTY;

      const onChunk = (chunk: Float32Array) => {
        v.wave.pushMany(chunk);
        for (const f of vad.push(chunk)) {
          v.energy.push(f.energyDb);
          v.zcr.push(f.zcr);
          v.threshold.push(f.thresholdDb);
          v.floor.push(f.noiseFloorDb);
          v.speech.push(f.speech ? 1 : 0);
          last.current = { ...last.current, speech: f.speech, calibrating: f.calibrating, energyDb: f.energyDb, zcr: f.zcr, noiseFloorDb: f.noiseFloorDb, thresholdDb: f.thresholdDb };
        }
      };

      const src = ctx.createMediaStreamSource(stream);
      const mute = ctx.createGain();
      mute.gain.value = 0; // keep the graph pulled without playing the mic back
      mute.connect(ctx.destination);

      let node: AudioWorkletNode | ScriptProcessorNode;
      let used: "worklet" | "script-processor" = "worklet";
      try {
        if (!ctx.audioWorklet) throw new Error("no worklet");
        await ctx.audioWorklet.addModule("/vad-worklet.js");
        const w = new AudioWorkletNode(ctx, "vad-capture", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
        w.port.onmessage = (e: MessageEvent<Float32Array>) => onChunk(e.data);
        node = w;
      } catch {
        used = "script-processor"; // fallback for browsers without AudioWorklet
        const sp = ctx.createScriptProcessor(2048, 1, 1);
        sp.onaudioprocess = (e) => onChunk(new Float32Array(e.inputBuffer.getChannelData(0)));
        node = sp;
      }
      src.connect(node);
      node.connect(mute);

      if (!alive.current) throw new Error("unmounted");
      const runtime: Runtime = { ctx, stream, src, node, mute, vad, raf: 0 };
      rt.current = runtime;
      let lastTick = 0;
      const loop = (t: number) => {
        if (rt.current !== runtime) return;
        if (t - lastTick > 66) {
          lastTick = t;
          takeSnapshot();
        }
        runtime.raf = requestAnimationFrame(loop);
      };
      runtime.raf = requestAnimationFrame(loop);
      stream.getAudioTracks()[0]?.addEventListener("ended", () => {
        if (rt.current === runtime) {
          setError("The microphone was disconnected.");
          stop();
        }
      });
      setEngine(used);
      setStatus("listening");
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close().catch(() => undefined);
      if (alive.current) {
        setError(micErrorMessage(e));
        setStatus("idle");
      }
    } finally {
      busy.current = false;
    }
  }, [stop, takeSnapshot]);

  // Parameter changes apply to the running detector immediately.
  useEffect(() => {
    rt.current?.vad.setParams(params);
  }, [params]);

  // Always release the microphone when leaving the page or the tab is closed.
  useEffect(() => {
    alive.current = true;
    const onHide = () => teardown();
    window.addEventListener("pagehide", onHide);
    return () => {
      alive.current = false;
      window.removeEventListener("pagehide", onHide);
      teardown();
    };
  }, [teardown]);

  const reset = useCallback(() => {
    rt.current?.vad.reset();
    setSnap(EMPTY);
  }, []);

  return { status, error, snap, viz, engine, start, stop, reset };
}
