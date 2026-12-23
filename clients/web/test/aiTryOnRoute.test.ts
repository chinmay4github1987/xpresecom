// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { me, getProduct, bayOf } = vi.hoisted(() => ({ me: vi.fn(), getProduct: vi.fn(), bayOf: vi.fn() }));
vi.mock("@/lib/api/auth", async (orig) => ({ ...(await orig<object>()), me }));
vi.mock("@/lib/catalog", async (orig) => ({ ...(await orig<object>()), getProduct }));
vi.mock("@/lib/store", async (orig) => ({ ...(await orig<object>()), bayOf, imageForColour: () => "/shirt.webp" }));

import { GET, POST } from "@/app/api/tryon/route";
import { ApiError } from "@/lib/api/client";
import { fashnTryOn } from "@/lib/server/fashn";

const PICTURE = "data:image/jpeg;base64,AAAA";
const fetchMock = vi.fn();
const fashnCalls = () => fetchMock.mock.calls.filter(([u]) => String(u).startsWith("https://api.fashn.ai"));

function ask({ token = "t", consent = "yes", type = "image/jpeg" }: { token?: string | null; consent?: string; type?: string } = {}) {
  const form = new FormData();
  form.append("photo", new Blob(["x"], { type }), "photo.jpg");
  form.append("productId", "p1");
  form.append("colour", "Navy");
  form.append("consent", consent);
  return POST(new Request("http://localhost/api/tryon", { method: "POST", body: form, headers: token ? { Authorization: `Bearer ${token}` } : {} }));
}

beforeEach(() => {
  vi.stubEnv("FASHN_API_KEY", "test-key");
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  me.mockResolvedValue({ id: crypto.randomUUID() });
  getProduct.mockResolvedValue({ id: "p1" });
  bayOf.mockReturnValue("Men");
  fetchMock.mockImplementation(async (url: string) =>
    String(url).endsWith("/run") ? Response.json({ id: "job1" })
      : String(url).includes("/status/") ? Response.json({ status: "completed", output: [PICTURE] })
      : new Response("img", { headers: { "content-type": "image/webp" } }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  for (const m of [fetchMock, me, getProduct, bayOf]) m.mockReset();
});

describe("AI try-on route", () => {
  it("is off without a key", async () => {
    vi.stubEnv("FASHN_API_KEY", "");
    expect(await GET().json()).toEqual({ enabled: false });
    expect((await ask()).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["nobody is signed in", 401, () => ask({ token: null })],
    ["the session is no longer valid", 401, () => { me.mockRejectedValue(new ApiError(401, { title: "x" } as never)); return ask(); }],
    ["the shopper hasn't agreed", 400, () => ask({ consent: "no" })],
    ["the file isn't a JPEG", 400, () => ask({ type: "text/html" })],
    ["the product is for children", 404, () => { bayOf.mockReturnValue("Kids"); return ask(); }],
  ])("sends nothing to the service when %s", async (_, status, run) => {
    expect((await run()).status).toBe(status);
    expect(fashnCalls()).toHaveLength(0);
  });

  it("returns the picture, and stops at the daily limit", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    me.mockResolvedValue({ id: "same-shopper" });
    for (let i = 0; i < 10; i++) {
      const pending = ask();
      while (fashnCalls().length < i * 2 + 1) await new Promise((r) => setImmediate(r));
      await vi.advanceTimersByTimeAsync(2000);
      const res = await pending;
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ image: PICTURE });
    }
    expect((await ask()).status).toBe(429);
    expect(fashnCalls()).toHaveLength(20);
  });
});

describe("FASHN client", () => {
  it("keeps polling through a hiccup and explains a declined photo", async () => {
    const replies = [Response.json({ id: "j" }), new Response("", { status: 502 }), Response.json({ status: "processing" }), Response.json({ status: "failed", error: { name: "ContentModerationError" } })];
    const fetchImpl = vi.fn(async () => replies.shift()!) as unknown as typeof fetch;
    await expect(fashnTryOn("k", "a", "b", { fetchImpl, pollMs: 0 })).rejects.toMatchObject({ status: 422 });
    expect(replies).toHaveLength(0);
  });
});
