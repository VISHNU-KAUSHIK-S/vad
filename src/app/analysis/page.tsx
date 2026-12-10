"use client";
import Link from "next/link";
import { useMemo } from "react";
import { DetectionSettings } from "@/components/DetectionSettings";
import { EnergyChart, ZCRChart } from "@/components/EnergyChart";
import { SpeechSegments } from "@/components/SpeechSegments";
import { StatisticsSummary } from "@/components/StatisticsCards";
import { Waveform } from "@/components/Waveform";
import { Card, ErrorBanner, PageHeader } from "@/components/ui";
import { useVAD } from "@/hooks/useVAD";
import { useViewport } from "@/hooks/useViewport";
import { computeStatistics } from "@/lib/statistics";

export default function AnalysisPage() {
  const { source, result, analyzing, error, setError } = useVAD();
  const { view, setView } = useViewport(result?.duration ?? 1);
  const stats = useMemo(() => (result ? computeStatistics(result.duration, result.segments) : null), [result]);

  return (
    <>
      <PageHeader title="Analysis" subtitle="Signal features behind the detection, on one shared time axis." />
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      {!result || !source || !stats ? (
        <Card>
          <div className="py-10 text-center">
            <p className="text-sm text-mute">{analyzing ? "Analyzing…" : "Nothing to show yet. Analyze an uploaded or recorded clip first."}</p>
            {!analyzing && (
              <Link href="/" className="mt-3 inline-block text-sm text-signal hover:underline">
                Go to Dashboard
              </Link>
            )}
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card
            title="Audio waveform"
            subtitle={`${source.name} · zoom and pan apply to all three graphs`}
            actions={analyzing ? <span className="text-xs text-warn">Re-analyzing…</span> : undefined}
          >
            <Waveform samples={source.samples} sampleRate={source.sampleRate} duration={result.duration} segments={result.segments} view={view} onViewChange={setView} height={220} />
          </Card>
          <Card title="Short-time energy" subtitle="Energy in dB (blue) · noise floor = 10th percentile (grey) · threshold = floor + margin (amber)">
            <EnergyChart result={result} view={view} />
          </Card>
          <Card title="Zero-crossing rate" subtitle="ZCR = crossings / frame length · amber line is the configured maximum">
            <ZCRChart result={result} view={view} />
          </Card>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-4">
              <SpeechSegments segments={result.segments} />
              <StatisticsSummary stats={stats} />
            </div>
            <DetectionSettings />
          </div>
        </div>
      )}
    </>
  );
}
