import type { ProductCategory } from "../../catalog";

export interface GarmentAnchor {
  /** Anchor point within the asset, normalized from its top-left corner. */
  x: number;
  y: number;
}

export interface GarmentConfig {
  id: string;
  productId: string;
  src: string;
  category: ProductCategory;
  referenceWidth: number;
  referenceHeight: number;
  shoulderAnchor: GarmentAnchor;
  shoulderWidthScale: number;
  torsoHeightScale: number;
  horizontalOffset: number;
  verticalOffset: number;
  scaleAdjustment: number;
  rotationAdjustment: number;
  tintOpacity: number;
}

export interface GarmentGeometry {
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
  rotation: number;
}
