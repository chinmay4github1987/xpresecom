// Products come from the Catalog API (/api/v1/products), fetched on every request so a vendor's new
// listing shows up straight away. Stores near you are still sample data until the Stores API.
import type { components } from "./api/schema";
import { ApiError, request } from "./api/client";

export type Colour = components["schemas"]["Colour"];
export type Product = components["schemas"]["Product"];
export type NewProduct = components["schemas"]["NewProduct"];
export type Department = Product["department"];

export type Store = { id: string; name: string; distanceKm: number; hours: string; note: string };

export const DEPARTMENTS: Department[] = ["Women", "Men", "Kids", "Beauty", "Home", "Studio"];
export const CATEGORIES: NewProduct["category"][] = ["Dresses", "Ethnic wear", "Casual wear", "Workwear", "Knitwear", "Coats & jackets", "Shoes", "Bags", "Accessories"];
export type Size = Product["sizes"][number];
/** The size runs a vendor picks from, in display order (same list as the server's CatalogTaxonomy). */
export const SIZE_GROUPS: { label: string; sizes: Size[] }[] = [
  { label: "Clothing", sizes: ["XS", "S", "M", "L", "XL", "XXL"] },
  { label: "Kids (age)", sizes: ["2Y", "4Y", "6Y", "8Y", "10Y", "12Y"] },
  { label: "Shoes (UK)", sizes: ["UK3", "UK4", "UK5", "UK6", "UK7", "UK8", "UK9", "UK10", "UK11"] },
];
export const SIZES: Size[] = SIZE_GROUPS.flatMap((g) => g.sizes);

export type ProductQuery = { department?: string; category?: string; q?: string };

// Server-side reads must not be cached: listings change whenever a vendor adds one.
const noStore = ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: "no-store" })) as typeof fetch;

export function searchProducts(query: ProductQuery, fetchImpl: typeof fetch = noStore): Promise<Product[]> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value?.trim()) params.set(key, value.trim());
  const qs = params.toString();
  return request<Product[]>("GET", qs ? `/products?${qs}` : "/products", { fetchImpl });
}

export function listProducts(fetchImpl: typeof fetch = noStore): Promise<Product[]> {
  return searchProducts({}, fetchImpl);
}

/** Undefined when the product doesn't exist (or the id isn't even a valid id). */
export async function getProduct(id: string, fetchImpl: typeof fetch = noStore): Promise<Product | undefined> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return undefined;
  try {
    return await request<Product>("GET", `/products/${id}`, { fetchImpl });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return undefined;
    throw err;
  }
}

export function listMyProducts(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<Product[]> {
  return request<Product[]>("GET", "/vendors/me/products", { accessToken, fetchImpl });
}

export function createProduct(accessToken: string, product: NewProduct, fetchImpl: typeof fetch = fetch): Promise<Product> {
  return request<Product>("POST", "/vendors/me/products", { body: product, accessToken, fetchImpl });
}

/** Same limits the server enforces; checked here too so a vendor hears about them before uploading. */
export const MAX_IMAGES = 5;
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** A message for the first file that breaks the rules, or null when they can all be uploaded. */
export function checkImages(files: File[], existing = 0): string | null {
  if (existing + files.length > MAX_IMAGES) return `A product can have at most ${MAX_IMAGES} images${existing ? ` (it has ${existing})` : ""}.`;
  const i = files.findIndex((f) => !IMAGE_TYPES.includes(f.type));
  if (i >= 0) return `${files[i].name} isn't a JPEG, PNG or WebP image.`;
  const big = files.find((f) => f.size > MAX_IMAGE_BYTES);
  return big ? `${big.name} is over 2 MB.` : null;
}

export function uploadProductImages(accessToken: string, productId: string, files: File[], fetchImpl: typeof fetch = fetch): Promise<Product> {
  const form = new FormData();
  for (const f of files) form.append("images", f);
  return request<Product>("POST", `/vendors/me/products/${productId}/images`, { body: form, accessToken, fetchImpl });
}

const stores: Store[] = [
  { id: "s-phoenix", name: "XpresEcom × Phoenix Marketcity", distanceKm: 2.4, hours: "open till 10 pm", note: "Pickup today after 6 pm" },
  { id: "s-forum", name: "Forum Mall partner store", distanceKm: 3.1, hours: "open till 9:30 pm", note: "Reserve in store" },
  { id: "s-indiranagar", name: "Indiranagar flagship", distanceKm: 5.8, hours: "open till 10 pm", note: "Try-on studio · book a slot" },
];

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
