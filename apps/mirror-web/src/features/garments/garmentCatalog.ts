import type { Product } from "../../catalog";
import type { GarmentConfig } from "./garmentTypes";

export const GARMENTS: Readonly<Record<string, GarmentConfig>> = {
  "linen-shirt": {
    id: "relaxed-linen-shirt",
    productId: "linen-shirt",
    src: "/garments/relaxed-linen-shirt.svg",
    category: "tops",
    referenceWidth: 320,
    referenceHeight: 360,
    shoulderAnchor: { x: 0.5, y: 0.13 },
    shoulderWidthScale: 1.72,
    torsoHeightScale: 1.08,
    horizontalOffset: 0,
    verticalOffset: 0.015,
    scaleAdjustment: 1,
    rotationAdjustment: 0,
    tintOpacity: 0.56,
  },
  "studio-tee": {
    id: "studio-cotton-tee",
    productId: "studio-tee",
    src: "/garments/studio-cotton-tee.svg",
    category: "tops",
    referenceWidth: 320,
    referenceHeight: 360,
    shoulderAnchor: { x: 0.5, y: 0.13 },
    shoulderWidthScale: 1.68,
    torsoHeightScale: 1.05,
    horizontalOffset: 0,
    verticalOffset: 0.01,
    scaleAdjustment: 1,
    rotationAdjustment: 0,
    tintOpacity: 0.58,
  },
};

export function getGarmentConfig(product: Product): GarmentConfig | null {
  const garment = GARMENTS[product.id];
  return garment && garment.category === product.category && garment.src === product.images.garmentOverlay
    ? garment
    : null;
}
