import { searchProducts } from "@/lib/catalog";

describe("searchProducts", () => {
  it("returns everything with no filters", async () => {
    expect((await searchProducts({})).length).toBe(4);
  });

  it("filters by department and category, ignoring case", async () => {
    expect((await searchProducts({ department: "women", category: "dresses" })).map((p) => p.id))
      .toEqual(["p-linen-wrap-midi", "p-satin-slip"]);
    expect(await searchProducts({ department: "Men" })).toEqual([]);
  });

  it("matches every search word against brand, name and category", async () => {
    expect((await searchProducts({ q: "libas kurta" })).map((p) => p.id)).toEqual(["p-block-print-kurta"]);
    expect((await searchProducts({ q: "  Midi  " })).length).toBe(2);
    expect(await searchProducts({ q: "midi kurta" })).toEqual([]);
  });
});
