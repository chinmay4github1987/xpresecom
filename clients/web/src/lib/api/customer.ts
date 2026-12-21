import type { components } from "./schema";
import { request } from "./client";

export type ClothingSize = components["schemas"]["ClothingSize"];
export type CustomerProfile = components["schemas"]["CustomerProfile"];
export type CustomerProfileUpdate = components["schemas"]["CustomerProfileUpdate"];

export const CLOTHING_SIZES: ClothingSize[] = ["XS", "S", "M", "L", "XL", "XXL"];

export function getCustomerProfile(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<CustomerProfile> {
  return request<CustomerProfile>("GET", "/customers/me/profile", { accessToken, fetchImpl });
}

export function updateCustomerProfile(accessToken: string, update: CustomerProfileUpdate, fetchImpl: typeof fetch = fetch): Promise<CustomerProfile> {
  return request<CustomerProfile>("PUT", "/customers/me/profile", { body: update, accessToken, fetchImpl });
}
