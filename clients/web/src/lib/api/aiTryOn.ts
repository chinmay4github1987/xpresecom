// The AI try-on picture, made by our own route (app/api/tryon), which holds the service's key.
import { ApiError, type Problem } from "./client";

/** Whether this server has an AI try-on service set up. */
export async function aiTryOnEnabled(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchImpl("/api/tryon");
    return res.ok && ((await res.json()) as { enabled?: boolean }).enabled === true;
  } catch {
    return false;
  }
}

/** Resolves to the finished picture as a data URI. Only call this once the shopper has agreed to send their photo. */
export async function requestAiTryOn(accessToken: string, req: { photo: Blob; productId: string; colour: string }, fetchImpl: typeof fetch = fetch): Promise<string> {
  const form = new FormData();
  form.append("photo", req.photo, "photo.jpg");
  form.append("productId", req.productId);
  form.append("colour", req.colour);
  form.append("consent", "yes");
  const res = await fetchImpl("/api/tryon", { method: "POST", headers: { Authorization: `Bearer ${accessToken}` }, body: form });
  const body = (await res.json().catch(() => ({}))) as { image?: string; title?: string };
  if (res.status === 401) throw new ApiError(401, { title: body.title ?? "Sign in again." } as Problem);
  if (!res.ok || !body.image) throw new Error(body.title ?? "The picture couldn't be made. Try again in a moment.");
  return body.image;
}
