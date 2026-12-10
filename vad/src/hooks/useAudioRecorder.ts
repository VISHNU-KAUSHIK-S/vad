"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AudioError, loadRecording, micErrorMessage, MIC_CONSTRAINTS } from "@/lib/audio";
import type { AudioSource } from "@/types/vad";

export type RecorderStatus = "idle" | "requesting" | "recording" | "processing";

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];

export function useAudioRecorder(onRecorded: (s: AudioSource) => void) {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const t0 = useRef(0);
  const discard = useRef(false);
  const alive = useRef(true);
  const cb = useRef(onRecorded);
  cb.current = onRecorded;

  const release = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const start = useCallback(async () => {
    if (status === "recording" || status === "requesting" || status === "processing") return;
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError(window.isSecureContext ? "Recording is not supported in this browser." : "Microphone access needs a secure context (HTTPS or localhost).");
      return;
    }
    setStatus("requesting");
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia(MIC_CONSTRAINTS);
    } catch (e) {
      if (alive.current) {
        setError(micErrorMessage(e));
        setStatus("idle");
      }
      return;
    }
    if (!alive.current) {
      s.getTracks().forEach((t) => t.stop());
      return;
    }
    stream.current = s;
    const mimeType = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m));
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(s, mimeType ? { mimeType } : undefined);
    } catch {
      release();
      setError("Recording could not be started in this browser.");
      setStatus("idle");
      return;
    }
    recorder.current = rec;
    chunks.current = [];
    discard.current = false;
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.current.push(e.data);
    };
    rec.onstop = async () => {
      release();
      if (discard.current || !alive.current) return;
      setStatus("processing");
      try {
        const blob = new Blob(chunks.current, { type: rec.mimeType || mimeType || "audio/webm" });
        const src = await loadRecording(blob, `Recording ${new Date().toLocaleTimeString()}`);
        if (alive.current) cb.current(src);
      } catch (e) {
        if (alive.current) setError(e instanceof AudioError ? e.message : "The recording could not be processed.");
      } finally {
        if (alive.current) setStatus("idle");
      }
    };
    s.getAudioTracks()[0]?.addEventListener("ended", () => {
      if (recorder.current?.state === "recording") recorder.current.stop();
    });
    rec.start(250);
    t0.current = performance.now();
    setSeconds(0);
    timer.current = setInterval(() => setSeconds((performance.now() - t0.current) / 1000), 100);
    setStatus("recording");
  }, [status, release]);

  const stop = useCallback(() => {
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      discard.current = true;
      if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
      release();
    };
  }, [release]);

  return { status, seconds, error, setError, start, stop };
}
