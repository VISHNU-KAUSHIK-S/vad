"use client";
import { Mic, MicOff, RotateCcw } from "lucide-react";
import { DetectionSettings } from "@/components/DetectionSettings";
import { LiveTrace, LiveWaveform } from "@/components/LiveCharts";
import { Button, Card, ErrorBanner, PageHeader, Readout } from "@/components/ui";
import { useLiveVAD } from "@/hooks/useLiveVAD";
import { useVAD } from "@/hooks/useVAD";

export default function LivePage() {
  const { params } = useVAD();
  const live = useLiveVAD(params);
  const { snap, status } = live;
  const listening = status === "listening";
  const total = snap.speechSec + snap.nonSpeechSec;
  const pct = total > 0 ? (snap.speechSec / total) * 100 : 0;
  const speech = listening && snap.speech;

  return (
    <>
      <PageHeader title="Live Detection" subtitle="Real-time detection from your microphone. Audio is processed locally and never stored or sent anywhere." />
      <div className="space-y-4">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3" role="status" aria-live="polite">
              <span className={`h-3 w-3 rounded-full ${speech ? "bg-speech shadow-[0_0_10px_rgba(52,211,153,0.7)]" : listening ? "bg-mute" : "bg-line"}`} />
              <div>
                <div className={`text-lg font-semibold tracking-wide ${speech ? "text-speech" : listening ? "text-ink" : "text-mute"}`}>
                  {!listening ? (status === "starting" ? "STARTING…" : "NOT LISTENING") : speech ? "SPEECH DETECTED" : "NON-SPEECH"}
                </div>
                <div className="text-xs text-mute">
                  {listening && snap.calibrating ? "Calibrating noise floor…" : listening ? `Noise floor ${snap.noiseFloorDb.toFixed(1)} dB · threshold ${snap.thresholdDb.toFixed(1)} dB` : "Press Start Listening to begin."}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="primary" onClick={live.start} disabled={listening} busy={status === "starting"}>
                <Mic className="h-4 w-4" /> Start Listening
              </Button>
              <Button variant="danger" onClick={live.stop} disabled={!listening}>
                <MicOff className="h-4 w-4" /> Stop Listening
              </Button>
              <Button variant="ghost" onClick={live.reset} disabled={total === 0} aria-label="Reset counters">
                <RotateCcw className="h-4 w-4" />
              </Button>
            </div>
          </div>
          {live.error && (
            <div className="mt-3">
              <ErrorBanner message={live.error} />
            </div>
          )}
        </Card>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          <Readout label="Energy" value={listening ? snap.energyDb.toFixed(1) : "—"} unit={listening ? "dB" : undefined} tone="signal" />
          <Readout label="ZCR" value={listening ? snap.zcr.toFixed(3) : "—"} tone="signal" />
          <Readout label="Speech" value={snap.speechSec.toFixed(1)} unit="s" tone="speech" />
          <Readout label="Non-speech" value={snap.nonSpeechSec.toFixed(1)} unit="s" />
          <Readout label="Speech %" value={pct.toFixed(1)} unit="%" tone="speech" />
          <Readout label="Segments" value={String(snap.segments)} />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card title="Live waveform" subtitle="Last 3 seconds">
              <LiveWaveform viz={live.viz} active={listening} />
            </Card>
            <Card title="Short-time energy" subtitle="dB · noise floor (grey) · threshold (amber) · speech shaded green · last 5 s">
              <LiveTrace viz={live.viz} active={listening} kind="energy" maxZcr={params.maxZcr} />
            </Card>
            <Card title="Zero-crossing rate" subtitle="Amber line: maximum ZCR setting">
              <LiveTrace viz={live.viz} active={listening} kind="zcr" maxZcr={params.maxZcr} height={110} />
            </Card>
          </div>
          <div className="space-y-4">
            <DetectionSettings live />
            <p className="px-1 text-xs leading-relaxed text-mute">
              The noise floor is a rolling 10th percentile of the last 5 seconds, so the first moments are used for calibration. Capture engine: {live.engine ?? "—"}. Browser echo cancellation, noise suppression and auto-gain are disabled so the energy and ZCR features stay faithful.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
