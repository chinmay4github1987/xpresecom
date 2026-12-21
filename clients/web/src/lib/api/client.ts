import type { components } from "./schema";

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

export async function request<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  { body, accessToken, fetchImpl = fetch }: { body?: unknown; accessToken?: string; fetchImpl?: typeof fetch } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json, application/problem+json" };
  // FormData (file uploads) sets its own multipart Content-Type with the boundary.
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let res: Response;
  try {
    const payload = body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body);
    res = await fetchImpl(`${baseUrl()}${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, { title: "Can't reach the XpresEcom API. Is the gateway running?" });
  }
  if (!res.ok) {
    const problem = res.headers.get("content-type")?.includes("json") ? ((await res.json()) as Problem) : undefined;
    throw new ApiError(res.status, problem);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Absolute URL for a path the API returns (such as an image url), resolved against the API's origin. */
export function apiAssetUrl(path: string): string {
  return new URL(path, baseUrl()).toString();
}
