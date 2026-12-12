export type FrameDecision = "duplicate" | "wait" | "skip" | "infer";

/** Decide if a new video frame should be sent to the inference worker. */
export function decideFrame(
  time: number,
  lastFrameAt: number,
  targetFps: number,
  busy: boolean,
  videoTime: number,
  lastVideoTime: number,
): FrameDecision {
  if (videoTime === lastVideoTime) return "duplicate";
  if (time - lastFrameAt < 1000 / targetFps) return "wait";
  return busy ? "skip" : "infer";
}
