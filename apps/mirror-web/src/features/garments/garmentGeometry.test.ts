import { describe, expect, it } from "vitest";
import { products } from "../../catalog";
import { GARMENTS } from "./garmentCatalog";
import { getGarmentConfig } from "./garmentCatalog";
import { calculateGarmentGeometry } from "./garmentGeometry";
import type { NormalizedLandmark } from "../pose/poseTypes";

function pose(): NormalizedLandmark[] {
  const result = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.9, presence: 0.9 }));
  result[11] = { x: 0.35, y: 0.3, visibility: 0.9, presence: 0.9 };
  result[12] = { x: 0.65, y: 0.34, visibility: 0.9, presence: 0.9 };
  result[23] = { x: 0.4, y: 0.65, visibility: 0.9, presence: 0.9 };
  result[24] = { x: 0.6, y: 0.65, visibility: 0.9, presence: 0.9 };
  return result;
}

const size = { width: 640, height: 480 };
const config = GARMENTS["studio-tee"];

describe("garment catalog metadata", () => {
  it("resolves local try-on assets only for matching top products", () => {
    expect(getGarmentConfig(products.find(({ id }) => id === "studio-tee")!)).toBe(GARMENTS["studio-tee"]);
    expect(getGarmentConfig(products.find(({ id }) => id === "linen-shirt")!)).toBe(GARMENTS["linen-shirt"]);
    expect(getGarmentConfig(products.find(({ id }) => id === "wide-trouser")!)).toBeNull();
  });
});

describe("garment geometry", () => {
  it("centers the shoulder anchor at the mirrored shoulder midpoint", () => {
    const geometry = calculateGarmentGeometry(pose(), size, size, config);
    expect(geometry?.anchorX).toBeCloseTo(320);
    expect(geometry?.anchorY).toBeCloseTo(153.6 + config.verticalOffset * (geometry?.height ?? 0));
  });

  it("scales from shoulder width while preserving the asset aspect ratio", () => {
    const geometry = calculateGarmentGeometry(pose(), size, size, config);
    expect(geometry?.width).toBeCloseTo(Math.hypot(192, 19.2) * config.shoulderWidthScale);
    expect((geometry?.width ?? 0) / (geometry?.height ?? 1)).toBeCloseTo(config.referenceWidth / config.referenceHeight);
  });

  it("uses the shoulder line angle without flipping the garment upside down", () => {
    const geometry = calculateGarmentGeometry(pose(), size, size, config);
    expect(geometry?.rotation).toBeLessThan(0);
    expect(Math.abs(geometry?.rotation ?? 0)).toBeLessThan(0.2);
  });

  it("uses the torso estimate when it requests more coverage than shoulder width", () => {
    const wideTorso = pose();
    wideTorso[23] = { ...wideTorso[23], y: 0.95 };
    wideTorso[24] = { ...wideTorso[24], y: 0.95 };
    const geometry = calculateGarmentGeometry(wideTorso, size, size, { ...config, torsoHeightScale: 1.5 });
    expect(geometry?.height).toBeGreaterThan(192 * config.shoulderWidthScale / (config.referenceWidth / config.referenceHeight));
  });

  it("rejects absent, low-confidence, malformed, and out-of-range anchors", () => {
    expect(calculateGarmentGeometry(null, size, size, config)).toBeNull();
    const low = pose(); low[11].visibility = 0.1;
    expect(calculateGarmentGeometry(low, size, size, config)).toBeNull();
    const unknown = pose(); unknown[11].visibility = Number.NaN;
    expect(calculateGarmentGeometry(unknown, size, size, config)).toBeNull();
    const outside = pose(); outside[12].x = 1.2;
    expect(calculateGarmentGeometry(outside, size, size, config)).toBeNull();
    const malformed = pose(); malformed[23].y = Number.NaN;
    expect(calculateGarmentGeometry(malformed, size, size, config)).toBeNull();
  });

  it("applies configurable horizontal, vertical, scale, and rotation adjustments", () => {
    const base = calculateGarmentGeometry(pose(), size, size, config)!;
    const adjusted = calculateGarmentGeometry(pose(), size, size, {
      ...config, horizontalOffset: 0.1, verticalOffset: 0.05, scaleAdjustment: 1.1, rotationAdjustment: 0.2,
    })!;
    expect(adjusted.anchorX - base.anchorX).toBeCloseTo(base.width * 0.1 * 1.1);
    expect(adjusted.anchorY - (153.6 + adjusted.height * config.verticalOffset)).toBeCloseTo(adjusted.height * (0.05 - config.verticalOffset));
    expect(adjusted.width / base.width).toBeCloseTo(1.1);
    expect(adjusted.rotation - base.rotation).toBeCloseTo(0.2);
  });

  it("maps through cover cropping before garment geometry is calculated", () => {
    const geometry = calculateGarmentGeometry(pose(), { width: 640, height: 480 }, { width: 320, height: 480 }, config);
    expect(geometry?.anchorX).toBeCloseTo(160);
    expect(geometry?.width).toBeGreaterThan(0);
  });
});
