"use client";
import { RotateCcw } from "lucide-react";
import { useVAD } from "@/hooks/useVAD";
import { DEFAULT_PARAMS, PARAM_LIMITS } from "@/lib/vad";
import type { VADParams } from "@/types/vad";
import { Button, Card } from "./ui";

type Row = { key: keyof VADParams; label: string; unit: string; digits: number; step?: number; help: string };
const ROWS: Row[] = [
  { key: "frameMs", label: "Frame Duration", unit: "ms", digits: 0, help: "Analysis window length." },
  { key: "hopMs", label: "Hop Duration", unit: "ms", digits: 0, help: "Step between frames (≤ frame)." },
  { key: "energyMarginDb", label: "Energy Margin", unit: "dB", digits: 1, help: "Above the noise floor to count as speech." },
  { key: "maxZcr", label: "Maximum ZCR", unit: "", digits: 2, help: "Above this, a frame needs +6 dB more energy (keeps /s/, /f/)." },
  { key: "smoothingFrames", label: "Smoothing Window", unit: "frames", digits: 0, step: 2, help: "Median filter length (odd)." },
];

export function DetectionSettings({ live = false }: { live?: boolean }) {
  const { params, setParams, resetParams, analyzing } = useVAD();
  const changed = (Object.keys(DEFAULT_PARAMS) as (keyof VADParams)[]).some((k) => params[k] !== DEFAULT_PARAMS[k]);
  return (
    <Card
      title="Detection Settings"
      subtitle={live ? "Applied to the running detector immediately." : "Re-runs the analysis automatically after the first Analyze."}
      actions={
        <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={resetParams} disabled={!changed} aria-label="Reset settings to defaults">
          <RotateCcw className="h-3.5 w-3.5" /> Defaults
        </Button>
      }
    >
      <div className="space-y-4">
        {ROWS.map((r) => {
          const lim = PARAM_LIMITS[r.key];
          const id = `param-${r.key}`;
          return (
            <div key={r.key}>
              <div className="flex items-baseline justify-between">
                <label htmlFor={id} className="text-sm">
                  {r.label}
                </label>
                <span className="font-mono text-sm tabular-nums text-signal">
                  {params[r.key].toFixed(r.digits)}
                  {r.unit && <span className="ml-1 text-xs text-mute">{r.unit}</span>}
                </span>
              </div>
              <input
                id={id}
                type="range"
                className="mt-1.5 w-full"
                min={lim.min}
                max={lim.max}
                step={r.step ?? lim.step}
                value={params[r.key]}
                onChange={(e) => setParams({ [r.key]: Number(e.target.value) })}
              />
              <div className="flex justify-between text-[11px] text-mute">
                <span>{lim.min}</span>
                <span>{lim.max}</span>
              </div>
              <p className="text-[11px] text-mute/80">{r.help}</p>
            </div>
          );
        })}
      </div>
      {analyzing && !live && <p className="mt-3 text-xs text-warn">Re-analysing…</p>}
    </Card>
  );
}
