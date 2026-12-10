"use client";
import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { VADResult } from "@/types/vad";
import { COLORS, PLOT_LEFT } from "@/lib/theme";
import { sliceFrames } from "@/lib/series";
import type { View } from "@/lib/viewport";
import { ticks } from "@/lib/viewport";

const AXIS = { stroke: COLORS.mute, fontSize: 11, tickLine: false } as const;
const MARGIN = { top: 8, right: 16, left: 0, bottom: 4 };

function useSeries(result: VADResult, view: View) {
  return useMemo(() => sliceFrames(result.frames, view.start, view.end), [result, view.start, view.end]);
}

export function SpeechAreas({ result, view }: { result: VADResult; view: View }) {
  return (
    <>
      {result.segments
        .filter((s) => s.end > view.start && s.start < view.end)
        .map((s) => (
          <ReferenceArea key={s.index} x1={Math.max(s.start, view.start)} x2={Math.min(s.end, view.end)} fill={COLORS.speech} fillOpacity={0.12} stroke="none" ifOverflow="hidden" />
        ))}
    </>
  );
}

export function EnergyChart({ result, view, height = 200 }: { result: VADResult; view: View; height?: number }) {
  const data = useSeries(result, view);
  const [yMin, yMax] = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const e of result.frames.energyDb) {
      if (e < lo) lo = e;
      if (e > hi) hi = e;
    }
    lo = Math.min(lo, result.noiseFloorDb);
    return [Math.floor((lo - 3) / 10) * 10, Math.ceil((hi + 3) / 10) * 10];
  }, [result]);

  return (
    <div style={{ height }} role="img" aria-label="Short-time energy in dB with noise floor and detection threshold">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 800, height }}>
        <LineChart data={data} margin={MARGIN}>
          <CartesianGrid stroke={COLORS.grid} vertical />
          <XAxis dataKey="t" type="number" domain={[view.start, view.end]} allowDataOverflow ticks={ticks(view.start, view.end, 8)} tickFormatter={(v: number) => String(+v.toFixed(3))} {...AXIS} />
          <YAxis width={PLOT_LEFT} domain={[yMin, yMax]} allowDataOverflow tickFormatter={(v: number) => `${v}`} label={{ value: "dB", angle: -90, position: "insideLeft", fill: COLORS.mute, fontSize: 11, dx: 8 }} {...AXIS} />
          <SpeechAreas result={result} view={view} />
          <ReferenceLine y={result.noiseFloorDb} stroke={COLORS.mute} strokeDasharray="4 4" ifOverflow="hidden" label={{ value: `noise floor ${result.noiseFloorDb.toFixed(1)} dB`, position: "insideBottomRight", fill: COLORS.mute, fontSize: 10 }} />
          <ReferenceLine y={result.thresholdDb} stroke={COLORS.warn} strokeDasharray="6 3" ifOverflow="hidden" label={{ value: `threshold ${result.thresholdDb.toFixed(1)} dB`, position: "insideTopRight", fill: COLORS.warn, fontSize: 10 }} />
          <Tooltip
            isAnimationActive={false}
            contentStyle={{ background: COLORS.panel, border: `1px solid ${COLORS.line}`, borderRadius: 6, fontSize: 12 }}
            labelFormatter={(v) => `t = ${Number(v).toFixed(3)} s`}
            formatter={(v) => [`${Number(v).toFixed(1)} dB`, "Energy"]}
          />
          <Line type="monotone" dataKey="energy" stroke={COLORS.signal} strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ZCRChart({ result, view, height = 180 }: { result: VADResult; view: View; height?: number }) {
  const data = useSeries(result, view);
  const yMax = useMemo(() => {
    let hi = result.params.maxZcr;
    for (const z of result.frames.zcr) if (z > hi) hi = z;
    return Math.min(1, Math.ceil((hi + 0.02) * 10) / 10);
  }, [result]);

  return (
    <div style={{ height }} role="img" aria-label="Zero-crossing rate with configured reference threshold">
      <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 800, height }}>
        <LineChart data={data} margin={MARGIN}>
          <CartesianGrid stroke={COLORS.grid} vertical />
          <XAxis dataKey="t" type="number" domain={[view.start, view.end]} allowDataOverflow ticks={ticks(view.start, view.end, 8)} tickFormatter={(v: number) => String(+v.toFixed(3))} label={{ value: "Time (s)", position: "insideBottom", offset: -2, fill: COLORS.mute, fontSize: 11 }} height={32} {...AXIS} />
          <YAxis width={PLOT_LEFT} domain={[0, yMax]} allowDataOverflow tickFormatter={(v: number) => v.toFixed(2)} {...AXIS} />
          <SpeechAreas result={result} view={view} />
          <ReferenceLine y={result.params.maxZcr} stroke={COLORS.warn} strokeDasharray="6 3" ifOverflow="hidden" label={{ value: `max ZCR ${result.params.maxZcr.toFixed(2)}`, position: "insideTopRight", fill: COLORS.warn, fontSize: 10 }} />
          <Tooltip
            isAnimationActive={false}
            contentStyle={{ background: COLORS.panel, border: `1px solid ${COLORS.line}`, borderRadius: 6, fontSize: 12 }}
            labelFormatter={(v) => `t = ${Number(v).toFixed(3)} s`}
            formatter={(v) => [Number(v).toFixed(3), "ZCR"]}
          />
          <Line type="monotone" dataKey="zcr" stroke={COLORS.signal} strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
