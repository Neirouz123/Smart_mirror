import { useEffect, useState } from "react";
import type { PoseMetrics } from "./poseTypes";

export function PoseDiagnostics({ metrics }: { metrics: PoseMetrics }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);
  const staleFor = metrics.lastPoseAt === null ? "—" : ((now - metrics.lastPoseAt) / 1000).toFixed(1) + " s";
  const resultAge = metrics.lastInferenceResultAt === null ? "—" : Math.max(0, now - metrics.lastInferenceResultAt).toFixed(0) + " ms";
  return <details className="pose-diagnostics">
    <summary>Developer diagnostics</summary>
    <dl>
      <div><dt>Inference</dt><dd>{metrics.inferenceMs.toFixed(1)} ms</dd></div>
      <div><dt>Inference rate</dt><dd>{metrics.inferenceFps.toFixed(1)} FPS</dd></div>
      <div><dt>Browser animation</dt><dd>{metrics.renderFps.toFixed(1)} FPS</dd></div>
      <div><dt>Skipped frames</dt><dd>{metrics.skippedFrames}</dd></div>
      <div><dt>Last detected pose</dt><dd>{staleFor}</dd></div>
      <div><dt>Latest result age</dt><dd>{resultAge}</dd></div>
      <div><dt>Input / target</dt><dd>{metrics.sourceWidth}×{metrics.sourceHeight} · {metrics.targetFps} FPS</dd></div>
      <div><dt>Profile</dt><dd>{metrics.adaptiveMode}</dd></div>
    </dl>
  </details>;
}
