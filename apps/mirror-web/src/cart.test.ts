import { describe, expect, it } from "vitest";
import { addCartLine, calculateCartSubtotal, changeCartQuantity, type CartLine } from "./cart";
import { products, STORE_CURRENCY } from "./catalog";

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

  it("keeps every catalog item in the single store currency", () => {
    expect(STORE_CURRENCY).toBe("USD");
    expect(products.every((item) => item.currency === STORE_CURRENCY)).toBe(true);
  });

  it("calculates one subtotal across multiple product lines in store currency", () => {
    const [first, second] = products;
    const lines: CartLine[] = [
      { productId: first.id, variantId: first.variants[1].id, quantity: 2, unitPrice: first.price },
      { productId: second.id, variantId: second.variants[1].id, quantity: 1, unitPrice: second.price },
    ];
    expect(calculateCartSubtotal(lines)).toBe(174);
    expect(products.map((item) => item.currency)).toEqual([STORE_CURRENCY, STORE_CURRENCY, STORE_CURRENCY, STORE_CURRENCY]);
  });
});
