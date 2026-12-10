"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { AudioSource, VADParams, VADResult } from "@/types/vad";
import { DEFAULT_PARAMS, sanitizeParams } from "@/lib/vad";
import { VADRunner } from "@/lib/vadClient";

interface VADContextValue {
  source: AudioSource | null;
  setSource: (s: AudioSource | null) => void;
  params: VADParams;
  setParams: (patch: Partial<VADParams>) => void;
  resetParams: () => void;
  result: VADResult | null;
  analyzing: boolean;
  analyze: () => void;
  error: string | null;
  setError: (e: string | null) => void;
}

const Ctx = createContext<VADContextValue | null>(null);

export function VADProvider({ children }: { children: ReactNode }) {
  const [source, setSourceState] = useState<AudioSource | null>(null);
  const [params, setParamsState] = useState<VADParams>(DEFAULT_PARAMS);
  const [result, setResult] = useState<VADResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzed, setAnalyzed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runner = useRef<VADRunner | null>(null);
  const req = useRef(0);
  const sourceRef = useRef(source);
  const paramsRef = useRef(params);
  sourceRef.current = source;
  paramsRef.current = params;

  useEffect(() => () => {
    runner.current?.dispose();
    runner.current = null;
  }, []);

  const run = useCallback(() => {
    const src = sourceRef.current;
    if (!src) return;
    if (!runner.current) runner.current = new VADRunner();
    const r = runner.current;
    if (r.loadedFor !== src) r.load(src, src.samples, src.sampleRate);
    const id = ++req.current;
    setAnalyzing(true);
    setError(null);
    r.analyze(paramsRef.current)
      .then((res) => {
        if (id !== req.current) return;
        setResult(res);
        setAnalyzed(true);
        setAnalyzing(false);
      })
      .catch((e: Error) => {
        if (id !== req.current) return;
        setError(e.message);
        setAnalyzing(false);
      });
  }, []);

  const setSource = useCallback((s: AudioSource | null) => {
    const prev = sourceRef.current;
    if (prev && prev !== s) URL.revokeObjectURL(prev.url);
    req.current++; // drop any in-flight analysis of the old audio
    setAnalyzing(false);
    setResult(null);
    setAnalyzed(false);
    setSourceState(s);
  }, []);

  const analyze = useCallback(() => {
    if (!sourceRef.current) {
      setError("Load or record some audio first.");
      return;
    }
    run();
  }, [run]);

  // Once a clip has been analysed, parameter changes re-run the detector automatically.
  useEffect(() => {
    if (!analyzed) return;
    const t = setTimeout(run, 150);
    return () => clearTimeout(t);
  }, [params, analyzed, run]);

  const setParams = useCallback((patch: Partial<VADParams>) => setParamsState((p) => sanitizeParams({ ...p, ...patch })), []);
  const resetParams = useCallback(() => setParamsState(DEFAULT_PARAMS), []);

  const value = useMemo(
    () => ({ source, setSource, params, setParams, resetParams, result, analyzing, analyze, error, setError }),
    [source, setSource, params, setParams, resetParams, result, analyzing, analyze, error],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useVAD(): VADContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useVAD must be used inside <VADProvider>");
  return v;
}
