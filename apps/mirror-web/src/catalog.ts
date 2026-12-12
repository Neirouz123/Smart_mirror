export type ProductCategory = "tops" | "bottoms" | "outerwear";
export const STORE_CURRENCY = "USD" as const;

export type ProductVariant = {
  id: string;
  size: string;
  color: string;
  colorName: string;
  stock: number;
  /** Reserved for future real reader mappings; no physical RFID IDs are configured in this demo. */
  rfidTagIds?: string[];
};

export type Product = {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: ProductCategory;
  price: number;
  currency: typeof STORE_CURRENCY;
  images: { thumbnail: string; garmentOverlay?: string };
  variants: ProductVariant[];
};

const variants = (product: string, colors: Array<[string, string]>, sizes = ["XS", "S", "M", "L", "XL"]): ProductVariant[] =>
  colors.flatMap(([color, colorName], colorIndex) => sizes.map((size, sizeIndex) => ({
    id: `${product}-${colorName.toLowerCase()}-${size.toLowerCase()}`,
    size, color, colorName,
    stock: (colorIndex + sizeIndex) % 5 === 0 ? 0 : 2 + ((colorIndex * 3 + sizeIndex) % 8),
  })));

const image = (color: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="12" fill="#f2efe9"/><path d="M42 22 23 34l-9 26 16 6 7-14v45h46V52l7 14 16-6-9-26-19-12-10 8H52z" fill="${color}"/><path d="M52 30c1 13 15 13 16 0" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2"/></svg>`)}`;

export const products: Product[] = [
  { id: "linen-shirt", sku: "SF-TOP-001", name: "Relaxed linen shirt", description: "Lightweight European flax linen with an easy, softly structured fit.", category: "tops", price: 68, currency: "USD", images: { thumbnail: image("#c8b99e"), garmentOverlay: "/garments/relaxed-linen-shirt.svg" }, variants: variants("linen-shirt", [["#c8b99e", "Oat"], ["#657568", "Olive"]]) },
  { id: "studio-tee", sku: "SF-TOP-002", name: "Studio cotton tee", description: "A substantial organic cotton jersey tee for everyday wear.", category: "tops", price: 38, currency: "USD", images: { thumbnail: image("#a9b7a2"), garmentOverlay: "/garments/studio-cotton-tee.svg" }, variants: variants("studio-tee", [["#a9b7a2", "Sage"], ["#e4dfd5", "Ecru"]]) },
  { id: "wide-trouser", sku: "SF-BOT-001", name: "Everyday wide trouser", description: "A fluid drape and relaxed straight leg in soft twill.", category: "bottoms", price: 84, currency: "USD", images: { thumbnail: image("#333c3b") }, variants: variants("wide-trouser", [["#333c3b", "Charcoal"], ["#b79c7e", "Camel"]]) },
  { id: "utility-jacket", sku: "SF-OUT-001", name: "Utility overshirt", description: "Midweight cotton twill with considered utility details.", category: "outerwear", price: 112, currency: "USD", images: { thumbnail: image("#9b7657") }, variants: variants("utility-jacket", [["#9b7657", "Clay"], ["#4d5d51", "Forest"]]) },
];
