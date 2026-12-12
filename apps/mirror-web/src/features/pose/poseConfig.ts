export const POSE_CONFIG = {
  modelUrl: "/models/pose_landmarker_lite.task",
  runningMode: "VIDEO" as const, numPoses: 1,
  initialWidth: 480, initialHeight: 360, initialTargetFps: 8,
  reducedWidth: 320, reducedHeight: 240, reducedTargetFps: 5,
  minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5,
  minTrackingConfidence: 0.5, reliableVisibility: 0.45,
  slowInferenceMs: 140, slowInferenceSamples: 5, noPoseClearMs: 750,
} as const;
export const POSE_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24],
  [23, 24], [23, 25], [25, 27], [27, 29], [29, 31], [24, 26], [26, 28],
  [28, 30], [30, 32], [11, 0], [12, 0],
];
