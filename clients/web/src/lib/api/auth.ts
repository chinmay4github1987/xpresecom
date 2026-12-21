import type { components } from "./schema";
import { request } from "./client";

export { ApiError, type Problem } from "./client";

export type LoginRequest = components["schemas"]["LoginRequest"];
export type RegisterRequest = components["schemas"]["RegisterRequest"];
export type TokenPair = components["schemas"]["TokenPair"];
export type UserProfile = components["schemas"]["UserProfile"];

export function login(req: LoginRequest, fetchImpl: typeof fetch = fetch): Promise<TokenPair> {
  return request<TokenPair>("POST", "/auth/login", { body: req, fetchImpl });
}

export function register(req: RegisterRequest, fetchImpl: typeof fetch = fetch): Promise<TokenPair> {
  return request<TokenPair>("POST", "/auth/register", { body: req, fetchImpl });
}

export function refresh(refreshToken: string, fetchImpl: typeof fetch = fetch): Promise<TokenPair> {
  return request<TokenPair>("POST", "/auth/refresh", { body: { refreshToken }, fetchImpl });
}

export function logout(accessToken: string, refreshToken: string, fetchImpl: typeof fetch = fetch): Promise<void> {
  return request<void>("POST", "/auth/logout", { body: { refreshToken }, accessToken, fetchImpl });
}

export function me(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<UserProfile> {
  return request<UserProfile>("GET", "/me", { accessToken, fetchImpl });
}
