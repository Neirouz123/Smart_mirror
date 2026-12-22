import { products, type Product, type ProductVariant } from "../../catalog";

export type DemoTagMapping = { tagId: string; productId: string; variantId: string };

// Synthetic labels only. These are not EPCs read from physical tags.
export const DEMO_TAG_MAPPINGS: DemoTagMapping[] = [
  { tagId: "DEMO-TAG-LINEN-OAT-M", productId: "linen-shirt", variantId: "linen-shirt-oat-m" },
  { tagId: "DEMO-TAG-TEE-SAGE-M", productId: "studio-tee", variantId: "studio-tee-sage-m" },
  { tagId: "DEMO-TAG-TROUSER-CHARCOAL-L", productId: "wide-trouser", variantId: "wide-trouser-charcoal-l" },
];

export type ResolvedDemoTag = { product: Product; variant: ProductVariant };

export function resolveDemoTag(tagId: string): ResolvedDemoTag | null {
  const mapping = DEMO_TAG_MAPPINGS.find((item) => item.tagId === tagId);
  const product = products.find((item) => item.id === mapping?.productId);
  const variant = product?.variants.find((item) => item.id === mapping?.variantId);
  return product && variant ? { product, variant } : null;
}
