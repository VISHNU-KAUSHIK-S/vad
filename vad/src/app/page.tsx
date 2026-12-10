"use client";
import { useMemo } from "react";
import { AudioUploader } from "@/components/AudioUploader";
import { AudioRecorder } from "@/components/AudioRecorder";
import { DetectionSettings } from "@/components/DetectionSettings";
import { StatisticsCards } from "@/components/StatisticsCards";
import { Waveform } from "@/components/Waveform";
import { Card, ErrorBanner, PageHeader } from "@/components/ui";
import { useVAD } from "@/hooks/useVAD";
import { useViewport } from "@/hooks/useViewport";
import { computeStatistics } from "@/lib/statistics";

export default function DashboardPage() {
  const { source, result, analyzing, error, setError } = useVAD();
  const { view, setView } = useViewport(source?.duration ?? 1);
  const stats = useMemo(() => (result ? computeStatistics(result.duration, result.segments) : null), [result]);

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Load or record audio, then detect which parts contain speech." />
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <AudioUploader />
          <AudioRecorder />
        </div>
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <StatisticsCards stats={stats} />
        <div className="grid gap-4 lg:grid-cols-3">
          <Card
            className="lg:col-span-2"
            title="Waveform"
            subtitle={source ? `${source.name} · speech regions in green` : "No audio loaded"}
            actions={analyzing ? <span className="text-xs text-warn">Analyzing…</span> : undefined}
          >
            {source ? (
              <Waveform samples={source.samples} sampleRate={source.sampleRate} duration={source.duration} segments={result?.segments ?? []} view={view} onViewChange={setView} />
            ) : (
              <p className="py-16 text-center text-sm text-mute">Upload a WAV file or record from the microphone to see its waveform.</p>
            )}
            {source && !result && !analyzing && <p className="mt-2 text-xs text-mute">Not analyzed yet — press Analyze.</p>}
          </Card>
          <DetectionSettings />
        </div>
      </div>
    </>
  );
}
