import type { SpeechSegment, Statistics } from "@/types/vad";

export function computeStatistics(duration: number, segments: SpeechSegment[]): Statistics {
  const speech = segments.reduce((a, s) => a + s.duration, 0);
  const speechDuration = Math.min(speech, duration);
  const longest = segments.reduce((m, s) => Math.max(m, s.duration), 0);
  return {
    totalDuration: duration,
    speechDuration,
    nonSpeechDuration: Math.max(0, duration - speechDuration),
    speechPercentage: duration > 0 ? (speechDuration / duration) * 100 : 0,
    segmentCount: segments.length,
    averageSegment: segments.length ? speechDuration / segments.length : 0,
    longestSegment: longest,
  };
}

export function formatSeconds(s: number, digits = 2): string {
  return `${s.toFixed(digits)} s`;
}

/** mm:ss.cc clock for timestamps. */
export function formatClock(s: number): string {
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest.toFixed(2).padStart(5, "0")}`;
}
