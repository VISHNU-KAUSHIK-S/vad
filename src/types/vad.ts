export interface VADParams {
  /** Frame length in ms (10–50). */
  frameMs: number;
  /** Hop length in ms (5–20). */
  hopMs: number;
  /** Energy margin above the noise floor in dB (3–25). */
  energyMarginDb: number;
  /** ZCR reference: frames above it need extra energy to count as speech (0.05–0.50). */
  maxZcr: number;
  /** Median filter length in frames (1–15). */
  smoothingFrames: number;
}

export interface SpeechSegment {
  index: number;
  start: number; // seconds
  end: number; // seconds
  duration: number; // seconds
}

export interface FrameFeatures {
  /** Frame centre times in seconds — the common time axis for all plots. */
  times: Float32Array;
  energyDb: Float32Array;
  zcr: Float32Array;
  /** Raw per-frame decision before smoothing. */
  rawMask: Uint8Array;
  /** Final decision after median filtering. */
  mask: Uint8Array;
}

export interface VADResult {
  params: VADParams;
  sampleRate: number;
  duration: number;
  frameLength: number; // samples
  hopLength: number; // samples
  frames: FrameFeatures;
  noiseFloorDb: number;
  thresholdDb: number;
  /** Extra dB demanded of frames whose ZCR exceeds maxZcr. */
  highZcrBoostDb: number;
  segments: SpeechSegment[];
}

export interface AudioSource {
  name: string;
  /** Mono samples, original scale. */
  samples: Float32Array;
  sampleRate: number;
  duration: number;
  /** Object URL for playback. */
  url: string;
  origin: "upload" | "recording";
}

export interface Statistics {
  totalDuration: number;
  speechDuration: number;
  nonSpeechDuration: number;
  speechPercentage: number;
  segmentCount: number;
  averageSegment: number;
  longestSegment: number;
}
