export type PoseState = "disabled" | "loading" | "ready" | "tracking" | "no_pose" | "low_confidence" | "error";
export interface NormalizedLandmark { x: number; y: number; z?: number; visibility?: number; presence?: number }
export interface PoseFrameResult { landmarks: NormalizedLandmark[] | null; inferenceMs: number; timestamp: number }
export interface PoseMetrics {
  inferenceMs: number; inferenceFps: number; renderFps: number; skippedFrames: number;
  lastPoseAt: number | null; lastInferenceResultAt: number | null;
  sourceWidth: number; sourceHeight: number; targetFps: number;
  adaptiveMode: "standard" | "reduced";
}
export interface PoseWorkerMessage { type: "ready" | "result" | "error" | "disposed"; payload?: PoseFrameResult; message?: string }
export type LandmarkVisibility = "reliable" | "low_confidence" | "invalid";
