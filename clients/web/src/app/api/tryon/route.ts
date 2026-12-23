// AI try-on for the smart mirror. The browser sends the shopper's photo here, with their consent; this adds the
// product's own photo and the service key, and returns the picture. Nothing is stored or logged. Each picture costs
// money, so it takes a signed-in shopper and has a daily limit.
import { ApiError, me } from "@/lib/api/auth";
import { apiAssetUrl } from "@/lib/api/client";
import { getProduct } from "@/lib/catalog";
import { fashnTryOn, TryOnError } from "@/lib/server/fashn";
import { bayOf, imageForColour } from "@/lib/store";

export const maxDuration = 150;

const MAX_PHOTO = 6 * 1024 * 1024;
const DAILY_LIMIT = 10;
/** Pictures asked for today, per shopper. In memory: it starts again when the server does, and each server counts its own. */
const used = new Map<string, { day: string; count: number }>();

const problem = (status: number, title: string) => Response.json({ title }, { status });
const dataUri = async (b: Blob, type: string) => `data:${type};base64,${Buffer.from(await b.arrayBuffer()).toString("base64")}`;

export function GET() {
  return Response.json({ enabled: !!process.env.FASHN_API_KEY });
}

export async function POST(request: Request) {
  const key = process.env.FASHN_API_KEY;
  if (!key) return problem(503, "The AI mirror isn't set up on this server.");

  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return problem(401, "Sign in to use the AI mirror.");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_PHOTO + 64 * 1024) return problem(413, "That photo is too large.");
  let userId: string;
  try {
    userId = (await me(token)).id;
  } catch (err) {
    return err instanceof ApiError && err.status === 401 ? problem(401, "Sign in to use the AI mirror.") : problem(503, "The AI mirror isn't available right now.");
  }

  const form = await request.formData().catch(() => null);
  const photo = form?.get("photo"), productId = form?.get("productId"), colour = form?.get("colour");
  if (form?.get("consent") !== "yes") return problem(400, "Your agreement is needed before your photo is sent.");
  if (!(photo instanceof Blob) || photo.type !== "image/jpeg" || photo.size === 0) return problem(400, "Send a JPEG photo.");
  if (photo.size > MAX_PHOTO) return problem(413, "That photo is too large.");
  if (typeof productId !== "string" || typeof colour !== "string") return problem(400, "Choose a product and colour.");

  try {
    const product = await getProduct(productId);
    const bay = product && bayOf(product);
    // Adults' clothes only: this must not re-dress children.
    const garmentUrl = product && (bay === "Women" || bay === "Men") ? imageForColour(product, colour) : undefined;
    if (!garmentUrl) return problem(404, "That product can't be tried on.");
    const garment = await fetch(apiAssetUrl(garmentUrl));
    if (!garment.ok) return problem(503, "The product's photo couldn't be loaded.");

    const day = new Date().toISOString().slice(0, 10);
    const count = used.get(userId)?.day === day ? used.get(userId)!.count : 0;
    if (count >= DAILY_LIMIT) return problem(429, `You've made ${DAILY_LIMIT} AI pictures today. More tomorrow.`);
    used.set(userId, { day, count: count + 1 });

    const image = await fashnTryOn(key, await dataUri(photo, "image/jpeg"), await dataUri(await garment.blob(), garment.headers.get("content-type") ?? "image/webp"));
    return Response.json({ image }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof TryOnError) return problem(err.status, err.message);
    console.error("AI try-on failed", err instanceof Error ? err.message : err);
    return problem(503, "The AI mirror isn't available right now.");
  }
}
