import { classifyLandmarks, mapLandmarkToCanvas } from "../pose/poseMetrics";
import { POSE_CONFIG } from "../pose/poseConfig";
import type { NormalizedLandmark } from "../pose/poseTypes";
import type { GarmentConfig, GarmentGeometry } from "./garmentTypes";

export interface CanvasSize { width: number; height: number }

const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(b.x - a.x, b.y - a.y);

/** Uses the same cover crop and mirror transform as the skeleton canvas. */
export function calculateGarmentGeometry(
  landmarks: readonly NormalizedLandmark[] | null,
  videoSize: CanvasSize,
  canvasSize: CanvasSize,
  config: GarmentConfig,
): GarmentGeometry | null {
  if (classifyLandmarks(landmarks) !== "reliable" || !landmarks) return null;
  const required = [landmarks[11], landmarks[12], landmarks[23], landmarks[24]];
  if (required.some((point) => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)
    || point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1
    || (point.visibility !== undefined && !Number.isFinite(point.visibility))
    || (point.presence !== undefined && !Number.isFinite(point.presence))
    || Math.min(point.visibility ?? 1, point.presence ?? 1) < POSE_CONFIG.reliableVisibility)) return null;
  if (![videoSize.width, videoSize.height, canvasSize.width, canvasSize.height,
    config.referenceWidth, config.referenceHeight, config.shoulderWidthScale, config.torsoHeightScale,
    config.scaleAdjustment, config.horizontalOffset, config.verticalOffset, config.rotationAdjustment,
    config.shoulderAnchor.x, config.shoulderAnchor.y, config.tintOpacity]
    .every(Number.isFinite)
    || videoSize.width <= 0 || videoSize.height <= 0 || canvasSize.width <= 0 || canvasSize.height <= 0
    || config.referenceWidth <= 0 || config.referenceHeight <= 0 || config.scaleAdjustment <= 0
    || config.shoulderAnchor.x < 0 || config.shoulderAnchor.x > 1 || config.shoulderAnchor.y < 0 || config.shoulderAnchor.y > 1
    || config.tintOpacity < 0 || config.tintOpacity > 1) return null;

  const map = (index: number) => mapLandmarkToCanvas(landmarks[index], videoSize.width, videoSize.height, canvasSize.width, canvasSize.height, true);
  const leftShoulder = map(11); const rightShoulder = map(12);
  const leftHip = map(23); const rightHip = map(24);
  if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) return null;
  const shoulderMidpoint = { x: (leftShoulder.x + rightShoulder.x) / 2, y: (leftShoulder.y + rightShoulder.y) / 2 };
  const hipMidpoint = { x: (leftHip.x + rightHip.x) / 2, y: (leftHip.y + rightHip.y) / 2 };
  const shoulderWidth = distance(leftShoulder, rightShoulder);
  const torsoHeight = distance(shoulderMidpoint, hipMidpoint);
  if (shoulderWidth < 1 || torsoHeight < 1) return null;

  const aspectRatio = config.referenceWidth / config.referenceHeight;
  const widthFromShoulders = shoulderWidth * config.shoulderWidthScale;
  const widthFromTorso = torsoHeight * aspectRatio * config.torsoHeightScale;
  const width = Math.max(widthFromShoulders, widthFromTorso) * config.scaleAdjustment;
  const height = width / aspectRatio;
  let angle = Math.atan2(rightShoulder.y - leftShoulder.y, rightShoulder.x - leftShoulder.x);
  // Shoulder direction is undirected; mirroring can reverse landmark order by 180°.
  if (angle > Math.PI / 2) angle -= Math.PI;
  else if (angle < -Math.PI / 2) angle += Math.PI;
  const geometry = {
    anchorX: shoulderMidpoint.x + config.horizontalOffset * width,
    anchorY: shoulderMidpoint.y + config.verticalOffset * height,
    width,
    height,
    rotation: angle + config.rotationAdjustment,
  };
  return Object.values(geometry).every(Number.isFinite) ? geometry : null;
}
