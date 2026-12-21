import type { components } from "./schema";
import { request } from "./client";

export type Review = components["schemas"]["Review"];
export type ReviewSummary = components["schemas"]["ReviewSummary"];
export type ProductReviews = components["schemas"]["ProductReviews"];
export type ReviewRequest = components["schemas"]["ReviewRequest"];

const path = (productId: string) => `/products/${encodeURIComponent(productId)}/reviews`;

/** Public; pass a token to have your own review marked `mine`. */
export const listReviews = (productId: string, token?: string, fetchImpl: typeof fetch = fetch) =>
  request<ProductReviews>("GET", path(productId), { accessToken: token, fetchImpl });

export const writeReview = (token: string, productId: string, review: ReviewRequest, fetchImpl: typeof fetch = fetch) =>
  request<ProductReviews>("PUT", `${path(productId)}/me`, { accessToken: token, body: review, fetchImpl });

export const deleteReview = (token: string, productId: string, fetchImpl: typeof fetch = fetch) =>
  request<ProductReviews>("DELETE", `${path(productId)}/me`, { accessToken: token, fetchImpl });

export const REVIEW_EVENT = "xpresecom:reviews";

/** Lets the buy box update its rating line after a review is posted. */
export function announceRating(summary: ReviewSummary): void {
  window.dispatchEvent(new CustomEvent(REVIEW_EVENT, { detail: summary }));
}
