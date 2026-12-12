import { POSE_CONFIG } from "./poseConfig";
import type { LandmarkVisibility, NormalizedLandmark } from "./poseTypes";
const REQUIRED_LANDMARKS = [11, 12, 23, 24] as const;
export function classifyLandmarks(landmarks: readonly NormalizedLandmark[] | null | undefined): LandmarkVisibility {
  if (!landmarks?.length) return "invalid";
  if (landmarks.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return "invalid";
  const anchors = REQUIRED_LANDMARKS.map((index) => landmarks[index]);
  if (anchors.some((point) => !point)) return "low_confidence";
  if (anchors.some((point) => Math.min(point.visibility ?? 1, point.presence ?? 1) < POSE_CONFIG.reliableVisibility)) return "low_confidence";
  return "reliable";
}
export interface CanvasPoint { x: number; y: number }
/** Map normalized source coordinates through object-fit:cover and the preview's scaleX(-1). */
export function mapLandmarkToCanvas(
  landmark: Pick<NormalizedLandmark, "x" | "y">,
  videoWidth: number, videoHeight: number, canvasWidth: number, canvasHeight: number, mirrored = true,
): CanvasPoint | null {
  if (![landmark.x, landmark.y, videoWidth, videoHeight, canvasWidth, canvasHeight].every(Number.isFinite)
    || videoWidth <= 0 || videoHeight <= 0 || canvasWidth <= 0 || canvasHeight <= 0) return null;
  const scale = Math.max(canvasWidth / videoWidth, canvasHeight / videoHeight);
  const renderedWidth = videoWidth * scale;
  const renderedHeight = videoHeight * scale;
  const offsetX = (canvasWidth - renderedWidth) / 2;
  const offsetY = (canvasHeight - renderedHeight) / 2;
  const sourceX = landmark.x * renderedWidth + offsetX;
  return { x: mirrored ? canvasWidth - sourceX : sourceX, y: landmark.y * renderedHeight + offsetY };
}
