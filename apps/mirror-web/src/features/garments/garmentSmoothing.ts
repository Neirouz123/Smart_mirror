import type { GarmentGeometry } from "./garmentTypes";

export const GARMENT_SMOOTHING_TAU_MS = 65;

/** Time-aware exponential smoothing with wrapped-angle interpolation. */
export class GarmentGeometrySmoother {
  private previous: GarmentGeometry | null = null;
  private previousAt: number | null = null;

  update(next: GarmentGeometry, timestamp: number): GarmentGeometry | null {
    if (!Object.values(next).every(Number.isFinite) || !Number.isFinite(timestamp)) {
      this.reset();
      return null;
    }
    if (!this.previous || this.previousAt === null || timestamp <= this.previousAt) {
      this.previous = { ...next };
      this.previousAt = timestamp;
      return { ...next };
    }
    const alpha = 1 - Math.exp(-(timestamp - this.previousAt) / GARMENT_SMOOTHING_TAU_MS);
    const deltaAngle = Math.atan2(Math.sin(next.rotation - this.previous.rotation), Math.cos(next.rotation - this.previous.rotation));
    const result = {
      anchorX: this.previous.anchorX + (next.anchorX - this.previous.anchorX) * alpha,
      anchorY: this.previous.anchorY + (next.anchorY - this.previous.anchorY) * alpha,
      width: this.previous.width + (next.width - this.previous.width) * alpha,
      height: this.previous.height + (next.height - this.previous.height) * alpha,
      rotation: this.previous.rotation + deltaAngle * alpha,
    };
    this.previous = result;
    this.previousAt = timestamp;
    return { ...result };
  }

  reset() {
    this.previous = null;
    this.previousAt = null;
  }
}
