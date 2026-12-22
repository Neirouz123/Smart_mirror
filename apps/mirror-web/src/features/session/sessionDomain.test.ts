import { describe, expect, it } from "vitest";
import { products } from "../../catalog";
import {
  createFittingSession,
  createSessionId,
  putOutfitPiece,
  recommendProducts,
  removeOutfitPiece,
  sessionTimeoutMs,
} from "./sessionDomain";

describe("fitting session and outfit domain", () => {
  it("creates unique sessions with a local start timestamp", () => {
    const first = createFittingSession(new Date("2026-12-22T12:00:00Z"));
    const second = createFittingSession(new Date("2026-12-22T12:00:01Z"));
    expect(first.startedAt).toBe("2026-12-22T12:00:00.000Z");
    expect(first.id).not.toBe(second.id);
    expect(createSessionId()).not.toBe(createSessionId());
  });

  it("adds outfit categories, replaces an item in the same category, and removes items", () => {
    const linen = products[0];
    const tee = products[1];
    const trousers = products[2];
    let outfit = putOutfitPiece([], linen, linen.variants.find((item) => item.stock > 0)!);
    outfit = putOutfitPiece(outfit, trousers, trousers.variants.find((item) => item.stock > 0)!);
    outfit = putOutfitPiece(outfit, tee, tee.variants.find((item) => item.stock > 0)!);
    expect(outfit.map((piece) => piece.productId)).toEqual(["wide-trouser", "studio-tee"]);
    expect(removeOutfitPiece(outfit, "tops")).toEqual([outfit[0]]);
  });

  it("recommends available complementary products and excludes outfit and cart items", () => {
    const trousers = products[2];
    const selected = putOutfitPiece([], trousers, trousers.variants.find((item) => item.stock > 0)!);
    const result = recommendProducts(products, selected, [{ productId: "linen-shirt", variantId: "x", quantity: 1, unitPrice: 68 }]);
    expect(result.map((item) => item.product.id)).toEqual(["studio-tee", "utility-jacket"]);
    expect(result[0].reason).toMatch(/Pairs well/);
    expect(result.every((item) => item.product.variants.some((variant) => variant.stock > 0))).toBe(true);
  });

  it("uses a sensible configurable timeout and rejects impractical values", () => {
    expect(sessionTimeoutMs(undefined)).toBe(900_000);
    expect(sessionTimeoutMs("30000")).toBe(30_000);
    expect(sessionTimeoutMs("bad")).toBe(900_000);
  });
});
