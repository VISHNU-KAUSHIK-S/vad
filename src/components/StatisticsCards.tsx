import type { Statistics } from "@/types/vad";
import { formatSeconds } from "@/lib/statistics";
import { Card, Readout } from "./ui";

export function StatisticsCards({ stats }: { stats: Statistics | null }) {
  const dash = "—";
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Readout label="Total Duration" value={stats ? stats.totalDuration.toFixed(2) : dash} unit={stats ? "s" : undefined} />
        <Readout label="Speech Duration" value={stats ? stats.speechDuration.toFixed(2) : dash} unit={stats ? "s" : undefined} tone="speech" />
        <Readout label="Non-Speech Duration" value={stats ? stats.nonSpeechDuration.toFixed(2) : dash} unit={stats ? "s" : undefined} />
        <Readout label="Speech Percentage" value={stats ? stats.speechPercentage.toFixed(1) : dash} unit={stats ? "%" : undefined} tone="speech" />
      </div>
      <p className="mt-2 text-xs text-mute">
        Detected speech segments: <span className="font-mono text-ink">{stats ? stats.segmentCount : dash}</span>
      </p>
    </div>
  );
}

export function StatisticsSummary({ stats }: { stats: Statistics }) {
  const rows: [string, string][] = [
    ["Total audio duration", formatSeconds(stats.totalDuration)],
    ["Speech duration", formatSeconds(stats.speechDuration)],
    ["Non-speech duration", formatSeconds(stats.nonSpeechDuration)],
    ["Speech percentage", `${stats.speechPercentage.toFixed(1)} %`],
    ["Speech segments", String(stats.segmentCount)],
    ["Average segment duration", stats.segmentCount ? formatSeconds(stats.averageSegment) : "—"],
    ["Longest segment", stats.segmentCount ? formatSeconds(stats.longestSegment) : "—"],
  ];
  return (
    <Card title="Statistical summary">
      <dl className="divide-y divide-line text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
            <dt className="text-mute">{k}</dt>
            <dd className="font-mono tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-mute">Non-speech covers silence and any background noise below the detection threshold; the detector does not classify noise types.</p>
    </Card>
  );
}
