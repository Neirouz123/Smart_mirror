import type { NormalizedLandmark, PoseWorkerMessage } from "./poseTypes";

export type PoseWorkerRequest =
  | { type: "init" }
  | { type: "frame"; bitmap: ImageBitmap; timestamp: number }
  | { type: "dispose" };

export interface PoseLandmarkerLike {
  close(): void;
  detectForVideo(bitmap: ImageBitmap, timestamp: number): { landmarks?: Array<Array<{
    x: number; y: number; z: number; visibility?: number; presence?: number;
  }>> };
}

export interface PoseWorkerScope {
  postMessage(message: PoseWorkerMessage): void;
  close(): void;
}

export type PoseWorkerLifecycleState = "idle" | "initializing" | "ready" | "failed" | "disposing" | "disposed";

/** Serializes asynchronous model startup with worker disposal and inference. */
export function createPoseWorkerRuntime(
  scope: PoseWorkerScope,
  createLandmarker: () => Promise<PoseLandmarkerLike>,
  now: () => number = () => performance.now(),
) {
  let state: PoseWorkerLifecycleState = "idle";
  let landmarker: PoseLandmarkerLike | null = null;
  let lastTimestamp = 0;
  let initialization: Promise<void> | null = null;
  let disposal: Promise<void> | null = null;

  const postError = (error: unknown) => {
    try {
      scope.postMessage({
        type: "error",
        message: error instanceof Error ? error.message : "Pose inference failed.",
      });
    } catch {
      // The worker may be shutting down; no further recovery is possible here.
    }
  };

  const initialize = () => {
    if (state !== "idle") return initialization;
    state = "initializing";
    initialization = (async () => {
      try {
        // Keep the created model in the runtime until disposal has awaited this promise.
        landmarker = await createLandmarker();
        if (state !== "initializing") return;
        state = "ready";
        scope.postMessage({ type: "ready" });
      } catch (error) {
        if (state === "initializing") {
          state = "failed";
          postError(error);
        }
      }
    })();
    return initialization;
  };

  const dispose = () => {
    if (disposal) return disposal;
    if (state === "disposed") return Promise.resolve();
    state = "disposing";
    disposal = (async () => {
      await initialization;
      const resource = landmarker;
      landmarker = null;
      try {
        resource?.close();
      } catch (error) {
        postError(error);
      }
      state = "disposed";
      try {
        // The acknowledgment is queued only after resource cleanup; close follows it.
        scope.postMessage({ type: "disposed" });
      } finally {
        scope.close();
      }
    })();
    return disposal;
  };

  const handleMessage = (event: MessageEvent<PoseWorkerRequest>) => {
    const request = event.data;
    if (request.type === "dispose") {
      void dispose();
      return;
    }
    if (state === "disposing" || state === "disposed" || state === "failed") {
      if (request.type === "frame") request.bitmap.close();
      return;
    }
    if (request.type === "init") {
      void initialize();
      return;
    }
    if (state !== "ready" || !landmarker) {
      request.bitmap.close();
      return;
    }

    try {
      const timestamp = Math.max(request.timestamp, lastTimestamp + 1);
      lastTimestamp = timestamp;
      const startedAt = now();
      const result = landmarker.detectForVideo(request.bitmap, timestamp);
      const inferenceMs = now() - startedAt;
      const raw = result.landmarks?.[0];
      const landmarks: NormalizedLandmark[] | null = raw?.map((point) => ({
        x: point.x, y: point.y, z: point.z, visibility: point.visibility, presence: point.presence,
      })) ?? null;
      scope.postMessage({
        type: "result",
        payload: { landmarks: landmarks?.length === 33 ? landmarks : null, inferenceMs, timestamp },
      });
    } catch (error) {
      state = "failed";
      postError(error);
    } finally {
      request.bitmap.close();
    }
  };

  return {
    handleMessage,
    dispose,
    get state() { return state; },
  };
}
