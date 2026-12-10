"use client";
import { useCallback, useEffect, useState } from "react";
import { clampView, zoomView, type View } from "@/lib/viewport";

export function useViewport(duration: number) {
  const [view, setViewState] = useState<View>({ start: 0, end: duration });

  useEffect(() => {
    setViewState({ start: 0, end: duration });
  }, [duration]);

  const setView = useCallback((v: View) => setViewState(clampView(v, duration)), [duration]);
  const zoom = useCallback(
    (factor: number, anchor?: number) =>
      setViewState((v) => zoomView(v, factor, anchor ?? (v.start + v.end) / 2, duration)),
    [duration],
  );
  const reset = useCallback(() => setViewState({ start: 0, end: duration }), [duration]);
  return { view, setView, zoom, reset };
}
