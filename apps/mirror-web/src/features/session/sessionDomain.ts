import type { Product, ProductCategory, ProductVariant } from "../../catalog";
import type { CartLine } from "../../cart";

export type FittingSession = { id: string; startedAt: string };
export type OutfitPiece = { productId: string; variantId: string; category: ProductCategory };
export type Recommendation = { product: Product; reason: string };

export function createSessionId(): string {
  return `fit-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
}

export function createFittingSession(now = new Date()): FittingSession {
  return { id: createSessionId(), startedAt: now.toISOString() };
}

export function putOutfitPiece(pieces: OutfitPiece[], product: Product, variant: ProductVariant): OutfitPiece[] {
  const piece = { productId: product.id, variantId: variant.id, category: product.category };
  return [...pieces.filter((current) => current.category !== product.category), piece];
}

export function removeOutfitPiece(pieces: OutfitPiece[], category: ProductCategory): OutfitPiece[] {
  return pieces.filter((piece) => piece.category !== category);
}

export function recommendProducts(
  products: readonly Product[],
  outfit: readonly OutfitPiece[],
  cart: readonly CartLine[],
  selectedProductId?: string,
): Recommendation[] {
  const categories = new Set(outfit.map((piece) => piece.category));
  const preferred: Array<{ category: ProductCategory; reason: string }> = [];
  if (categories.has("bottoms") && !categories.has("tops")) preferred.push({ category: "tops", reason: "Pairs well with your selected trousers." });
  if (categories.has("tops") && !categories.has("bottoms")) preferred.push({ category: "bottoms", reason: "Completes your look with a complementary bottom." });
  if (!categories.has("tops") && !categories.has("bottoms")) preferred.push({ category: "tops", reason: "A versatile top is a good place to start your outfit." });
  if (!categories.has("outerwear")) preferred.push({ category: "outerwear", reason: "Adds a layer to your selected look." });

  const excluded = new Set([
    ...outfit.map((piece) => piece.productId),
    ...cart.map((line) => line.productId),
    ...(selectedProductId ? [selectedProductId] : []),
  ]);
  const recommendations: Recommendation[] = [];
  for (const suggestion of preferred) {
    const product = products.find((item) => item.category === suggestion.category && !excluded.has(item.id) && item.variants.some((variant) => variant.stock > 0));
    if (!product) continue;
    recommendations.push({ product, reason: suggestion.reason });
    excluded.add(product.id);
  }
  return recommendations;
}

export function sessionTimeoutMs(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 10_000 ? parsed : 15 * 60_000;
}
