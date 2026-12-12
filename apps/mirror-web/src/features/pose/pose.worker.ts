/// <reference lib="webworker" />
import { PoseLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderSource from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?raw";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";
import { POSE_CONFIG } from "./poseConfig";
import { createPoseWorkerRuntime } from "./poseWorkerRuntime";

const scope = self as DedicatedWorkerGlobalScope;
const runtime = createPoseWorkerRuntime(scope, async () => {
  const wasmLoaderPath = URL.createObjectURL(new Blob([wasmLoaderSource], { type: "text/javascript" }));
  try {
    return await PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
      baseOptions: { modelAssetPath: POSE_CONFIG.modelUrl, delegate: "CPU" },
      runningMode: POSE_CONFIG.runningMode,
      numPoses: POSE_CONFIG.numPoses,
      minPoseDetectionConfidence: POSE_CONFIG.minPoseDetectionConfidence,
      minPosePresenceConfidence: POSE_CONFIG.minPosePresenceConfidence,
      minTrackingConfidence: POSE_CONFIG.minTrackingConfidence,
      outputSegmentationMasks: false,
    });
  } finally {
    URL.revokeObjectURL(wasmLoaderPath);
  }
});

scope.onmessage = runtime.handleMessage;
export {};
