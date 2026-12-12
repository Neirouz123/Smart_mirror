/// <reference lib="webworker" />
import { PoseLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderSource from "@mediapipe/tasks-vision/vision_wasm_module_internal.js?raw";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";
import { POSE_CONFIG } from "./poseConfig";
import type { NormalizedLandmark, PoseWorkerMessage } from "./poseTypes";
type WorkerRequest = { type: "init" } | { type: "frame"; bitmap: ImageBitmap; timestamp: number } | { type: "dispose" };
let landmarker: PoseLandmarker | null = null;
let lastTimestamp = 0;
let disposeRequested = false;
const scope = self as DedicatedWorkerGlobalScope;
scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.type === "init") {
      if (!landmarker) {
        const wasmLoaderPath = URL.createObjectURL(new Blob([wasmLoaderSource], { type: "text/javascript" }));
        try {
          const vision = { wasmLoaderPath, wasmBinaryPath };
          const created = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: POSE_CONFIG.modelUrl, delegate: "CPU" },
            runningMode: POSE_CONFIG.runningMode, numPoses: POSE_CONFIG.numPoses,
            minPoseDetectionConfidence: POSE_CONFIG.minPoseDetectionConfidence,
            minPosePresenceConfidence: POSE_CONFIG.minPosePresenceConfidence,
            minTrackingConfidence: POSE_CONFIG.minTrackingConfidence, outputSegmentationMasks: false,
          });
          if (disposeRequested) { created.close(); return; }
          landmarker = created;
        } finally {
          URL.revokeObjectURL(wasmLoaderPath);
        }
      }
      scope.postMessage({ type: "ready" } satisfies PoseWorkerMessage);
    } else if (request.type === "frame") {
      try {
        if (!landmarker) throw new Error("Pose model has not initialized.");
        const timestamp = Math.max(request.timestamp, lastTimestamp + 1);
        lastTimestamp = timestamp;
        const startedAt = performance.now();
        const result = landmarker.detectForVideo(request.bitmap, timestamp);
        const inferenceMs = performance.now() - startedAt;
        const raw = result.landmarks?.[0];
        const landmarks: NormalizedLandmark[] | null = raw?.map((point) => ({
          x: point.x, y: point.y, z: point.z, visibility: point.visibility, presence: point.presence,
        })) ?? null;
        scope.postMessage({
          type: "result",
          payload: { landmarks: landmarks?.length === 33 ? landmarks : null, inferenceMs, timestamp },
        } satisfies PoseWorkerMessage);
      } finally {
        request.bitmap.close();
      }
    } else {
      disposeRequested = true;
      landmarker?.close();
      landmarker = null;
      scope.postMessage({ type: "disposed" } satisfies PoseWorkerMessage);
      scope.close();
    }
  } catch (error) {
    scope.postMessage({ type: "error", message: error instanceof Error ? error.message : "Pose inference failed." } satisfies PoseWorkerMessage);
  }
};
export {};
