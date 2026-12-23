// FASHN virtual try-on (https://docs.fashn.ai/api-reference/tryon-max), called from the server only: the key must
// never reach the browser. The photo goes in the request itself and the result comes back the same way
// (return_base64), so FASHN keeps no copy of the photo and drops the result within the hour.
const API = "https://api.fashn.ai/v1";
const POLL_MS = 2000;
const TIMEOUT_MS = 120_000;

/** A failure with words fit to show the shopper. */
export class TryOnError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

type Status = { status: string; output?: string[] | string | null; error?: { name?: string } | string | null };

export async function fashnTryOn(key: string, person: string, garment: string, { fetchImpl = fetch, pollMs = POLL_MS }: { fetchImpl?: typeof fetch; pollMs?: number } = {}): Promise<string> {
  const headers = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const started = await fetchImpl(`${API}/run`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model_name: "tryon-max",
      inputs: { model_image: person, product_image: garment, resolution: "1k", generation_mode: "balanced", output_format: "jpeg", return_base64: true },
    }),
  });
  const run = (await started.json().catch(() => ({}))) as { id?: string; error?: string };
  if (!started.ok || !run.id) {
    console.error("FASHN run refused", started.status, run.error);
    throw new TryOnError(started.status === 429 ? "The AI mirror is busy. Try again in a moment." : "The AI mirror isn't available right now.", 503);
  }

  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, pollMs));
    const res = await fetchImpl(`${API}/status/${encodeURIComponent(run.id)}`, { headers });
    if (res.status === 429 || res.status >= 500) continue; // a passing hiccup: the picture is still being made
    if (!res.ok) {
      console.error("FASHN status refused", res.status);
      throw new TryOnError("The AI mirror isn't available right now.", 503);
    }
    const s = (await res.json()) as Status;
    if (s.status === "failed") {
      const name = typeof s.error === "object" ? s.error?.name : s.error;
      console.error("FASHN prediction failed", name);
      throw name === "ContentModerationError" ? new TryOnError("The AI service declined this photo. Try a different one.", 422)
        : name === "ImageLoadError" || name === "InputValidationError" ? new TryOnError("The AI service couldn't use this photo. Try one that shows you from the front.", 422)
        : new TryOnError("The picture couldn't be made. Try again in a moment.", 503);
    }
    if (s.status === "completed") {
      const image = Array.isArray(s.output) ? s.output[0] : s.output;
      if (!image?.startsWith("data:image/")) throw new TryOnError("The picture couldn't be made. Try again in a moment.", 503);
      return image;
    }
  }
  throw new TryOnError("The picture is taking too long. Try again in a moment.", 504);
}
