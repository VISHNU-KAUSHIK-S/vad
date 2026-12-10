import type { SpeechSegment } from "@/types/vad";
import { formatClock } from "@/lib/statistics";
import { Card } from "./ui";

export function SpeechSegments({ segments }: { segments: SpeechSegment[] }) {
  return (
    <Card title="Speech segments" subtitle={`${segments.length} detected`}>
      {segments.length === 0 ? (
        <p className="text-sm text-mute">No speech detected with the current settings. Try a lower energy margin.</p>
      ) : (
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-panel text-[11px] uppercase tracking-wider text-mute">
              <tr>
                <th className="py-2 pr-3 font-medium">#</th>
                <th className="py-2 pr-3 font-medium">Start</th>
                <th className="py-2 pr-3 font-medium">End</th>
                <th className="py-2 text-right font-medium">Duration</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {segments.map((s) => (
                <tr key={s.index} className="border-t border-line">
                  <td className="py-2 pr-3 text-mute">{s.index}</td>
                  <td className="py-2 pr-3">{formatClock(s.start)}</td>
                  <td className="py-2 pr-3">{formatClock(s.end)}</td>
                  <td className="py-2 text-right text-speech">{s.duration.toFixed(2)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
