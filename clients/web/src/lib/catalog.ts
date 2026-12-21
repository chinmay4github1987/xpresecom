// SAMPLE CATALOG (fixture). The Catalog and Inventory APIs arrive in Phase 2;
// until then the storefront reads these records. Swap `catalogSource` for an
// HTTP adapter against /api/v1/products when it exists. Nothing here is live stock.

export type Colour = { name: string; hex: string };

export type Product = {
  id: string;
  brand: string;
  name: string;
  price: number; // INR, inclusive of taxes
  mrp: number;
  colours: Colour[];
  sizes: string[];
  tryOnReady: boolean;
  rating: { average: number; count: number };
  category: string;
};

export type Store = { id: string; name: string; distanceKm: number; hours: string; note: string };

export const catalogSource = "fixture" as const;

const products: Product[] = [
  { id: "p-linen-wrap-midi", brand: "Zara Studio", name: "Linen wrap midi dress", price: 2399, mrp: 3999, category: "Dresses",
    colours: [{ name: "Sage", hex: "#A8B89E" }, { name: "Navy", hex: "#293359" }, { name: "Wine", hex: "#8C3345" }, { name: "Sand", hex: "#DBCDB3" }],
    sizes: ["XS", "S", "M", "L", "XL"], tryOnReady: true, rating: { average: 4.4, count: 1248 } },
  { id: "p-navy-pleated-midi", brand: "W for Woman", name: "Navy pleated midi", price: 2799, mrp: 3499, category: "Workwear",
    colours: [{ name: "Navy", hex: "#293359" }, { name: "Black", hex: "#141414" }],
    sizes: ["S", "M", "L", "XL"], tryOnReady: true, rating: { average: 4.2, count: 386 } },
  { id: "p-block-print-kurta", brand: "Libas", name: "Block-print kurta set", price: 1899, mrp: 2999, category: "Ethnic wear",
    colours: [{ name: "Indigo", hex: "#33457A" }, { name: "Rust", hex: "#B2552F" }, { name: "Ivory", hex: "#EFE7D6" }],
    sizes: ["XS", "S", "M", "L", "XL", "XXL"], tryOnReady: false, rating: { average: 4.5, count: 2210 } },
  { id: "p-satin-slip", brand: "Vero Moda", name: "Satin slip dress", price: 2199, mrp: 3299, category: "Dresses",
    colours: [{ name: "Champagne", hex: "#D9C3A0" }, { name: "Emerald", hex: "#1F5C46" }],
    sizes: ["XS", "S", "M", "L"], tryOnReady: true, rating: { average: 4.1, count: 512 } },
];

const stores: Store[] = [
  { id: "s-phoenix", name: "XpresEcom × Phoenix Marketcity", distanceKm: 2.4, hours: "open till 10 pm", note: "Pickup today after 6 pm" },
  { id: "s-forum", name: "Forum Mall partner store", distanceKm: 3.1, hours: "open till 9:30 pm", note: "Reserve in store" },
  { id: "s-indiranagar", name: "Indiranagar flagship", distanceKm: 5.8, hours: "open till 10 pm", note: "Try-on studio · book a slot" },
];

export async function listProducts(): Promise<Product[]> {
  return products;
}

export async function getProduct(id: string): Promise<Product | undefined> {
  return products.find((p) => p.id === id);
}

export async function listNearbyStores(): Promise<Store[]> {
  return [...stores].sort((a, b) => a.distanceKm - b.distanceKm);
}

export function discountPercent(price: number, mrp: number): number {
  if (mrp <= 0 || price >= mrp) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
export function formatInr(amount: number): string {
  return inr.format(amount);
}
