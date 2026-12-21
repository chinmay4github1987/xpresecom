import { createProduct, getProduct, searchProducts } from "@/lib/catalog";

const json = (status: number, body: unknown, type = "application/json") =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": type } });

describe("catalog API client", () => {
  it("sends only the filters that are set", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => json(200, []));
    await searchProducts({ department: "Women", category: " ", q: " midi dress " }, fetchMock);
    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:8080/api/v1/products?department=Women&q=midi+dress");
    await searchProducts({}, fetchMock);
    expect(fetchMock.mock.calls[1][0]).toBe("http://localhost:8080/api/v1/products");
  });

  it("returns undefined for a missing product or a malformed id, without calling the API for the latter", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(404, { title: "Not found" }, "application/problem+json"));
    expect(await getProduct("01940000-0000-7000-8000-000000000009", fetchMock)).toBeUndefined();
    expect(await getProduct("p-linen-wrap-midi", fetchMock)).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("lists a vendor product with the bearer token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(201, { id: "x" }));
    await createProduct("tok", { brand: "B", name: "N", department: "Women", category: "Dresses", price: 1, sizes: ["M"], colours: [{ name: "Red", hex: "#FF0000" }] }, fetchMock);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8080/api/v1/vendors/me/products");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer tok");
  });
});
