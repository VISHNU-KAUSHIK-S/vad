"use client";
import { Mic, Square } from "lucide-react";
import { useVAD } from "@/hooks/useVAD";
import { useAudioRecorder } from "@/hooks/useAudioRecorder";
import { Button, Card, ErrorBanner } from "./ui";

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${(s % 60).toFixed(1).padStart(4, "0")}`;

export function AudioRecorder() {
  const { source, setSource, analyze, analyzing } = useVAD();
  const rec = useAudioRecorder(setSource);
  const mine = source?.origin === "recording" ? source : null;
  const recording = rec.status === "recording";

  return (
    <Card title="Record Audio" subtitle="Microphone → in-browser recording (never uploaded)">
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-md border border-line bg-bg/40 px-3 py-2.5">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-mute">
            <span className={`h-2 w-2 rounded-full ${recording ? "animate-pulse bg-danger" : "bg-line"}`} />
            {recording ? "Recording" : rec.status === "requesting" ? "Waiting for permission" : rec.status === "processing" ? "Decoding" : "Ready"}
          </div>
          <span className="font-mono text-lg tabular-nums" aria-live="off">
            {clock(recording ? rec.seconds : mine ? mine.duration : 0)}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={rec.start} busy={rec.status === "requesting"} disabled={recording || rec.status === "processing"}>
            <Mic className="h-4 w-4" /> Start Recording
          </Button>
          <Button variant="danger" onClick={rec.stop} disabled={!recording}>
            <Square className="h-4 w-4" /> Stop Recording
          </Button>
        </div>
        <ErrorBanner message={rec.error} onDismiss={() => rec.setError(null)} />
        {mine && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2 font-mono text-xs">
              <div className="rounded border border-line px-2 py-1.5">
                <div className="text-mute">Duration</div>
                {mine.duration.toFixed(2)} s
              </div>
              <div className="rounded border border-line px-2 py-1.5">
                <div className="text-mute">Sample rate</div>
                {mine.sampleRate.toLocaleString()} Hz
              </div>
            </div>
            <audio controls src={mine.url} aria-label="Recording playback" />
          </div>
        )}
        <Button variant="primary" className="w-full" disabled={!mine || recording} busy={analyzing && !!mine} onClick={analyze}>
          Analyze Recording
        </Button>
      </div>
    </Card>
  );
}
