import type { components } from "./schema";
import { request } from "./client";

export type Cart = components["schemas"]["Cart"];
export type CartLine = components["schemas"]["CartLine"];
export type AddToCart = components["schemas"]["AddToCart"];

export const getCart = (token: string, fetchImpl: typeof fetch = fetch) => request<Cart>("GET", "/cart", { accessToken: token, fetchImpl });

export const addToCart = (token: string, item: AddToCart, fetchImpl: typeof fetch = fetch) =>
  request<Cart>("POST", "/cart/items", { body: item, accessToken: token, fetchImpl });

export const setCartQuantity = (token: string, lineId: string, quantity: number, fetchImpl: typeof fetch = fetch) =>
  request<Cart>("PATCH", `/cart/items/${lineId}`, { body: { quantity }, accessToken: token, fetchImpl });

export const removeCartLine = (token: string, lineId: string, fetchImpl: typeof fetch = fetch) =>
  request<Cart>("DELETE", `/cart/items/${lineId}`, { accessToken: token, fetchImpl });

/** Lets the header badge follow the bag without refetching it: dispatched whenever the bag changes. */
export const CART_EVENT = "xpresecom:cart";

export function announceCart(itemCount: number): void {
  window.dispatchEvent(new CustomEvent<number>(CART_EVENT, { detail: itemCount }));
}
