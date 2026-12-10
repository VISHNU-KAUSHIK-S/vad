"use client";
import { useRef, useState } from "react";
import { FileAudio, Upload } from "lucide-react";
import { useVAD } from "@/hooks/useVAD";
import { AudioError, loadWavFile } from "@/lib/audio";
import { Button, Card, ErrorBanner } from "./ui";

export function AudioUploader() {
  const { source, setSource, analyze, analyzing } = useVAD();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [drag, setDrag] = useState(false);
  const mine = source?.origin === "upload" ? source : null;

  async function handle(file: File | undefined) {
    if (!file) return;
    setError(null);
    setLoading(true);
    try {
      setSource(await loadWavFile(file));
    } catch (e) {
      setError(e instanceof AudioError ? e.message : "The file could not be loaded.");
    } finally {
      setLoading(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <Card title="Upload Audio" subtitle="WAV, mono or stereo — decoded in your browser">
      <div className="space-y-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void handle(e.dataTransfer.files[0]);
          }}
          className={`flex flex-col items-center gap-2 rounded-md border border-dashed px-4 py-5 text-center transition-colors ${drag ? "border-signal bg-signal/5" : "border-line"}`}
        >
          <Upload className="h-5 w-5 text-mute" />
          <p className="text-sm text-mute">Drop a .wav file here or</p>
          <input ref={input} id="wav-input" type="file" accept=".wav,audio/wav,audio/x-wav,audio/wave" className="sr-only" onChange={(e) => void handle(e.target.files?.[0])} />
          <Button variant="secondary" busy={loading} onClick={() => input.current?.click()}>
            Choose file
          </Button>
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        {mine && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              <FileAudio className="h-4 w-4 shrink-0 text-signal" />
              <span className="min-w-0 truncate" title={mine.name}>
                {mine.name}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-2 font-mono text-xs">
              <div className="rounded border border-line px-2 py-1.5">
                <dt className="text-mute">Duration</dt>
                <dd>{mine.duration.toFixed(2)} s</dd>
              </div>
              <div className="rounded border border-line px-2 py-1.5">
                <dt className="text-mute">Sample rate</dt>
                <dd>{mine.sampleRate.toLocaleString()} Hz</dd>
              </div>
            </dl>
            <audio controls src={mine.url} preload="metadata" aria-label="Uploaded audio playback" />
          </div>
        )}
        <Button variant="primary" className="w-full" disabled={!mine} busy={analyzing && !!mine} onClick={analyze}>
          Analyze Audio
        </Button>
      </div>
    </Card>
  );
}
