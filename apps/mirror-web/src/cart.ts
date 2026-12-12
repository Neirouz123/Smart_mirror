import type { Product, ProductVariant } from "./catalog";

export type CartLine = { productId: string; variantId: string; quantity: number; unitPrice: number };

export function calculateCartSubtotal(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
}

export function addCartLine(lines: CartLine[], product: Product, variant: ProductVariant): CartLine[] {
  if (variant.stock < 1) return lines;
  const index = lines.findIndex((line) => line.productId === product.id && line.variantId === variant.id);
  if (index < 0) return [...lines, { productId: product.id, variantId: variant.id, quantity: 1, unitPrice: product.price }];
  return lines.map((line, i) => i === index ? { ...line, quantity: Math.min(variant.stock, line.quantity + 1) } : line);
}

export function changeCartQuantity(lines: CartLine[], productId: string, variantId: string, delta: number, stock: number): CartLine[] {
  if (stock < 1) return lines.filter((line) => line.productId !== productId || line.variantId !== variantId);
  return lines.map((line) => line.productId === productId && line.variantId === variantId
    ? { ...line, quantity: Math.max(1, Math.min(stock, line.quantity + delta)) } : line);
}
