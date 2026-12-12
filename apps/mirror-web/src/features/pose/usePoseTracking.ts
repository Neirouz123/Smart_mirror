import { useEffect, useRef, useState, type RefObject } from "react";
import { PoseTracker } from "./PoseTracker";
import { POSE_CONFIG } from "./poseConfig";
import { classifyLandmarks } from "./poseMetrics";
import { decideFrame } from "./poseScheduler";
import type { NormalizedLandmark, PoseMetrics, PoseState, PoseWorkerMessage } from "./poseTypes";

const emptyMetrics: PoseMetrics = {
  inferenceMs: 0, inferenceFps: 0, renderFps: 0, skippedFrames: 0, lastPoseAt: null, lastInferenceResultAt: null,
  sourceWidth: POSE_CONFIG.initialWidth, sourceHeight: POSE_CONFIG.initialHeight,
  targetFps: POSE_CONFIG.initialTargetFps, adaptiveMode: "standard",
};
// StrictMode remounts and camera toggles share this chain to prevent overlapping model workers.
let disposalChain: Promise<void> = Promise.resolve();
const trackerDisposals = new WeakMap<PoseTracker, Promise<void>>();

function queueTrackerDisposal(tracker: PoseTracker): Promise<void> {
  const existing = trackerDisposals.get(tracker);
  if (existing) return existing;
  const disposal = disposalChain.then(() => tracker.dispose());
  disposalChain = disposal.catch(() => undefined);
  trackerDisposals.set(tracker, disposalChain);
  return disposalChain;
}

export function usePoseTracking(videoRef: RefObject<HTMLVideoElement | null>, cameraActive: boolean) {
  const [enabled, setEnabled] = useState(false);
  const [state, setState] = useState<PoseState>("disabled");
  const [landmarks, setLandmarks] = useState<NormalizedLandmark[] | null>(null);
  const [metrics, setMetrics] = useState(emptyMetrics);
  const [message, setMessage] = useState("");
  const metricsRef = useRef(emptyMetrics);
  const activeRef = useRef(false);

  useEffect(() => {
    if (!cameraActive || !enabled) {
      activeRef.current = false;
      setLandmarks(null);
      setMessage("");
      setState("disabled");
      return;
    }
    let cancelled = false;
    let workerFailed = false;
    let tracker: PoseTracker | null = null;
    let frameHandle = 0;
    let lastFrameAt = 0;
    let lastVideoTime = -1;
    let busy = false;
    let skippedFrames = 0;
    let slowSamples = 0;
    let lastResultAt = 0;
    let noPoseTimer = 0;
    let quality: "standard" | "reduced" = "standard";
    let lastState: PoseState = "loading";
    const initial = { ...emptyMetrics };
    metricsRef.current = initial;
    setMetrics(initial);
    setState("loading");
    setMessage("");
    setLandmarks(null);

    const publish = (patch: Partial<PoseMetrics>) => {
      const next = { ...metricsRef.current, ...patch };
      metricsRef.current = next;
      setMetrics(next);
    };
    const removeWorkerListeners = (instance: PoseTracker) => {
      instance.worker.removeEventListener("message", onMessage);
      instance.worker.removeEventListener("error", onWorkerError);
      instance.worker.removeEventListener("messageerror", onWorkerMessageError);
    };
    const failWorker = (errorMessage: string) => {
      if (cancelled) return;
      workerFailed = true;
      lastState = "error";
      activeRef.current = false;
      setState("error");
      setLandmarks(null);
      setMessage(errorMessage);
      if (tracker) {
        removeWorkerListeners(tracker);
        void queueTrackerDisposal(tracker);
      }
    };
    const onWorkerError = (event: Event) => {
      const error = event as ErrorEvent;
      failWorker(error.message || "Pose worker stopped unexpectedly. Disable tracking and retry.");
    };
    const onWorkerMessageError = () => failWorker("Pose worker sent an unreadable message. Disable tracking and retry.");
    const onMessage = (event: MessageEvent<PoseWorkerMessage>) => {
      if (cancelled || !activeRef.current) return;
      if (event.data.type === "ready") {
        lastState = "ready";
        setState("ready");
        return;
      }
      if (event.data.type === "error") {
        failWorker(event.data.message ?? "Pose tracking failed. Disable tracking and retry.");
        return;
      }
      const result = event.data.payload;
      if (event.data.type !== "result" || !result) return;
      busy = false;
      const now = performance.now();
      const fps = lastResultAt ? 1000 / (now - lastResultAt) : 0;
      lastResultAt = now;
      publish({ inferenceMs: result.inferenceMs, inferenceFps: fps, skippedFrames, lastInferenceResultAt: Date.now() });
      if (result.inferenceMs >= POSE_CONFIG.slowInferenceMs) slowSamples += 1;
      else slowSamples = Math.max(0, slowSamples - 1);
      if (quality === "standard" && slowSamples >= POSE_CONFIG.slowInferenceSamples) {
        quality = "reduced";
        publish({
          adaptiveMode: quality, sourceWidth: POSE_CONFIG.reducedWidth,
          sourceHeight: POSE_CONFIG.reducedHeight, targetFps: POSE_CONFIG.reducedTargetFps,
        });
      }
      const classification = classifyLandmarks(result.landmarks);
      if (classification === "invalid") {
        setLandmarks(null);
        if (lastState !== "no_pose") { lastState = "no_pose"; setState("no_pose"); }
        window.clearTimeout(noPoseTimer);
        noPoseTimer = window.setTimeout(() => { if (!cancelled) setLandmarks(null); }, POSE_CONFIG.noPoseClearMs);
        return;
      }
      if (classification === "low_confidence") {
        setLandmarks(null);
        lastState = "low_confidence";
        setState("low_confidence");
        return;
      }
      window.clearTimeout(noPoseTimer);
      lastState = "tracking";
      setLandmarks(result.landmarks);
      setState("tracking");
      publish({ lastPoseAt: Date.now() });
    };

    const start = async () => {
      await disposalChain;
      if (cancelled) return;
      try {
        tracker = new PoseTracker();
        tracker.worker.addEventListener("message", onMessage);
        tracker.worker.addEventListener("error", onWorkerError);
        tracker.worker.addEventListener("messageerror", onWorkerMessageError);
        await tracker.ready;
        if (cancelled || workerFailed) return;
        activeRef.current = true;
        lastState = "ready";
        setState("ready");
        const schedule = async (time: number) => {
          if (cancelled || !activeRef.current) return;
          const video = videoRef.current;
          if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            const decision = decideFrame(time, lastFrameAt, metricsRef.current.targetFps, busy, video.currentTime, lastVideoTime);
            if (decision === "infer" || decision === "skip") {
              lastVideoTime = video.currentTime;
              lastFrameAt = time;
              if (decision === "skip") skippedFrames += 1;
              else {
                busy = true;
                const width = quality === "standard" ? POSE_CONFIG.initialWidth : POSE_CONFIG.reducedWidth;
                const height = quality === "standard" ? POSE_CONFIG.initialHeight : POSE_CONFIG.reducedHeight;
                try {
                  const bitmap = await createImageBitmap(video, { resizeWidth: width, resizeHeight: height, resizeQuality: "low" });
                  if (cancelled || !activeRef.current) bitmap.close();
                  else tracker?.postFrame(bitmap, performance.now());
                } catch (error) {
                  busy = false;
                  failWorker(error instanceof Error ? error.message : "Could not read the camera frame.");
                  return;
                }
              }
            }
          }
          frameHandle = requestAnimationFrame((nextTime) => void schedule(nextTime));
        };
        frameHandle = requestAnimationFrame((time) => void schedule(time));
      } catch (error) {
        if (cancelled) return;
        activeRef.current = false;
        setState("error");
        setMessage(error instanceof Error ? error.message : "Pose model initialization failed. Install the local model, then retry.");
        if (tracker) {
          removeWorkerListeners(tracker);
          await queueTrackerDisposal(tracker);
        }
      }
    };
    void start();
    return () => {
      cancelled = true;
      activeRef.current = false;
      window.cancelAnimationFrame(frameHandle);
      window.clearTimeout(noPoseTimer);
      if (tracker) {
        removeWorkerListeners(tracker);
        void queueTrackerDisposal(tracker);
      }
    };
  }, [cameraActive, enabled, videoRef]);

  useEffect(() => {
    if (!enabled || !cameraActive) return;
    let frames = 0;
    let startedAt = performance.now();
    let raf = 0;
    const drawFrame = (time: number) => {
      frames += 1;
      if (time - startedAt >= 1000) {
        const next = { ...metricsRef.current, renderFps: frames * 1000 / (time - startedAt) };
        metricsRef.current = next;
        setMetrics(next);
        frames = 0;
        startedAt = time;
      }
      raf = requestAnimationFrame(drawFrame);
    };
    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, [cameraActive, enabled]);

  return { enabled, setEnabled, state: cameraActive && enabled ? state : "disabled",
    landmarks: cameraActive && enabled && state === "tracking" ? landmarks : null, metrics, message };
}
