import { describe, expect, it } from "vitest";
import { GarmentGeometrySmoother } from "./garmentSmoothing";
import type { GarmentGeometry } from "./garmentTypes";

const geometry = (anchorX: number, rotation = 0): GarmentGeometry => ({ anchorX, anchorY: 100, width: 200, height: 225, rotation });

describe("garment geometry smoothing", () => {
  it("uses the first valid measurement without startup lag", () => {
    const smoother = new GarmentGeometrySmoother();
    expect(smoother.update(geometry(10), 100)).toEqual(geometry(10));
  });

  it("eases a small movement by elapsed time", () => {
    const smoother = new GarmentGeometrySmoother();
    smoother.update(geometry(0), 0);
    const result = smoother.update(geometry(10), 16)!;
    expect(result.anchorX).toBeGreaterThan(0);
    expect(result.anchorX).toBeLessThan(10);
  });

  it("responds to a larger movement without accumulating an offset", () => {
    const smoother = new GarmentGeometrySmoother();
    smoother.update(geometry(0), 0);
    const afterMove = smoother.update(geometry(100), 500)!;
    expect(afterMove.anchorX).toBeGreaterThan(99);
    expect(smoother.update(geometry(100), 1000)?.anchorX).toBeCloseTo(100);
  });

  it("resets on tracking loss and reacquires immediately on recovery", () => {
    const smoother = new GarmentGeometrySmoother();
    smoother.update(geometry(10), 100);
    smoother.reset();
    expect(smoother.update(geometry(300), 200)).toEqual(geometry(300));
  });

  it("rejects invalid numerical values and safely reinitializes", () => {
    const smoother = new GarmentGeometrySmoother();
    smoother.update(geometry(10), 100);
    expect(smoother.update(geometry(Number.NaN), 110)).toBeNull();
    const recovered = smoother.update(geometry(30), 120);
    expect(recovered).toEqual(geometry(30));
    expect(Object.values(recovered ?? {}).every(Number.isFinite)).toBe(true);
  });

  it("interpolates across the wrapped angle boundary using the shorter direction", () => {
    const smoother = new GarmentGeometrySmoother();
    smoother.update(geometry(0, Math.PI - 0.05), 0);
    const result = smoother.update(geometry(0, -Math.PI + 0.05), 16)!;
    expect(Math.abs(result.rotation)).toBeGreaterThan(3);
  });
});
