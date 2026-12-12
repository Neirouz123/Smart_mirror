import { describe, expect, it } from "vitest";
import { addCartLine, changeCartQuantity, type CartLine } from "./cart";
import { products } from "./catalog";

describe("variant cart rules", () => {
  const product = products[0];
  const available = product.variants.find((variant) => variant.stock > 0)!;
  const soldOut = product.variants.find((variant) => variant.stock === 0)!;

  it("does not create a cart line for a sold-out variant", () => {
    const lines: CartLine[] = [];
    expect(addCartLine(lines, product, soldOut)).toBe(lines);
  });

  it("merges duplicates, respects stock, and clamps quantity changes", () => {
    let lines: CartLine[] = [];
    for (let i = 0; i < available.stock + 2; i += 1) lines = addCartLine(lines, product, available);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(available.stock);
    lines = changeCartQuantity(lines, product.id, available.id, 1, available.stock);
    expect(lines[0].quantity).toBe(available.stock);
    lines = changeCartQuantity(lines, product.id, available.id, -99, available.stock);
    expect(lines[0].quantity).toBe(1);
  });

  it("removes a line if its inventory becomes unavailable", () => {
    const lines = [{ productId: product.id, variantId: available.id, quantity: 2, unitPrice: product.price }];
    expect(changeCartQuantity(lines, product.id, available.id, 1, 0)).toEqual([]);
  });
});
