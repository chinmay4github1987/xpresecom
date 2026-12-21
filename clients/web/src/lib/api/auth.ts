import type { components } from "./schema";

export type LoginRequest = components["schemas"]["LoginRequest"];
export type RegisterRequest = components["schemas"]["RegisterRequest"];
export type TokenPair = components["schemas"]["TokenPair"];
export type Problem = components["schemas"]["Problem"];

export class ApiError extends Error {
  constructor(readonly status: number, readonly problem?: Problem) {
    super(problem?.detail ?? problem?.title ?? `Request failed with status ${status}`);
  }
}

const baseUrl = () => process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080/api/v1";

async function post<T>(path: string, body: unknown, fetchImpl: typeof fetch): Promise<T> {
  let res: Response;
  try {
    res = await fetchImpl(`${baseUrl()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, application/problem+json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { title: "Can't reach the XpresEcom API. Is the gateway running?" });
  }
  if (!res.ok) {
    const problem = res.headers.get("content-type")?.includes("json") ? ((await res.json()) as Problem) : undefined;
    throw new ApiError(res.status, problem);
  }
  return (await res.json()) as T;
}

export function login(req: LoginRequest, fetchImpl: typeof fetch = fetch): Promise<TokenPair> {
  return post<TokenPair>("/auth/login", req, fetchImpl);
}

export function register(req: RegisterRequest, fetchImpl: typeof fetch = fetch): Promise<TokenPair> {
  return post<TokenPair>("/auth/register", req, fetchImpl);
}
