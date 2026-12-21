import type { components } from "./schema";

export type LoginRequest = components["schemas"]["LoginRequest"];
export type RegisterRequest = components["schemas"]["RegisterRequest"];
export type TokenPair = components["schemas"]["TokenPair"];
export type UserProfile = components["schemas"]["UserProfile"];
export type Problem = components["schemas"]["Problem"];

export class ApiError extends Error {
  constructor(readonly status: number, readonly problem?: Problem) {
    super(problem?.detail ?? problem?.title ?? `Request failed with status ${status}`);
  }

  /** Validation failures (422) keyed by request field, e.g. { password: "Use 10 to 128 characters." }. */
  get fieldErrors(): Record<string, string> {
    return this.problem?.errors ?? {};
  }
}

const baseUrl = () => process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080/api/v1";

async function request<T>(
  method: "GET" | "POST",
  path: string,
  { body, accessToken, fetchImpl = fetch }: { body?: unknown; accessToken?: string; fetchImpl?: typeof fetch } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json, application/problem+json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let res: Response;
  try {
    res = await fetchImpl(`${baseUrl()}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, { title: "Can't reach the XpresEcom API. Is the gateway running?" });
  }
  if (!res.ok) {
    const problem = res.headers.get("content-type")?.includes("json") ? ((await res.json()) as Problem) : undefined;
    throw new ApiError(res.status, problem);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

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
