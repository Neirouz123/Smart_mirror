import { useCallback, useEffect, useRef, type RefObject } from "react";
import { POSE_CONNECTIONS } from "./poseConfig";
import { mapLandmarkToCanvas } from "./poseMetrics";
import type { NormalizedLandmark, PoseState } from "./poseTypes";
interface Props { videoRef: RefObject<HTMLVideoElement | null>; landmarks: NormalizedLandmark[] | null; state: PoseState }
export function PoseOverlay({ videoRef, landmarks, state }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarksRef = useRef(landmarks);
  const stateRef = useRef(state);
  landmarksRef.current = landmarks;
  stateRef.current = state;
  const draw = useCallback(() => {
    const canvas = canvasRef.current; const video = videoRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !video) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.round(bounds.width * dpr); const height = Math.round(bounds.height * dpr);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, bounds.width, bounds.height);
    const points = landmarksRef.current;
    if (stateRef.current !== "tracking" || !points || !video.videoWidth || !video.videoHeight) return;
    const mapped = points.map((point) => mapLandmarkToCanvas(point, video.videoWidth, video.videoHeight, bounds.width, bounds.height, true));
    context.lineWidth = 2.4; context.strokeStyle = "rgba(201, 237, 131, 0.88)";
    context.fillStyle = "rgba(235, 255, 198, 0.96)"; context.lineCap = "round"; context.lineJoin = "round";
    context.beginPath();
    for (const [from, to] of POSE_CONNECTIONS) {
      const a = mapped[from]; const b = mapped[to];
      if (!a || !b || a.x < -12 || a.x > bounds.width + 12 || b.x < -12 || b.x > bounds.width + 12) continue;
      context.moveTo(a.x, a.y); context.lineTo(b.x, b.y);
    }
    context.stroke();
    for (const point of mapped) {
      if (!point || point.x < 0 || point.x > bounds.width || point.y < 0 || point.y > bounds.height) continue;
      context.beginPath(); context.arc(point.x, point.y, 3.2, 0, Math.PI * 2); context.fill();
    }
  }, [videoRef]);
  useEffect(() => {
    draw();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    window.addEventListener("resize", draw);
    return () => {
      observer.disconnect(); window.removeEventListener("resize", draw);
      const context = canvas.getContext("2d"); context?.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [draw, landmarks, state]);
  return <canvas ref={canvasRef} className="pose-overlay" aria-hidden="true" data-testid="pose-overlay" />;
}
