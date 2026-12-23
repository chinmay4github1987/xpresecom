import { describe, expect, it } from "vitest";
import type { Product } from "@/lib/catalog";
import { colourMatch, labOf, matchOf, rankProducts, shapeMatch } from "@/lib/mirrorMatch";

const WARM = "rgb(196, 148, 104)", COOL = "rgb(228, 186, 180)";

describe("mirror colour match", () => {
  it("reads hex and rgb the same way", () => {
    expect(labOf("#C49468")).toEqual(labOf(WARM));
    expect(labOf("#FFFFFF").L).toBeCloseTo(100, 0);
  });
  it("prefers a colour that stands apart from the skin over one that matches it", () => {
    expect(colourMatch(WARM, "#293359")).toBeGreaterThan(colourMatch(WARM, "#C49468"));
  });
  it("favours warm colours on warm skin and cool ones on cool skin", () => {
    const rust = "#8E3B12", blue = "#1F3F8F";
    expect(colourMatch(WARM, rust) - colourMatch(WARM, blue)).toBeGreaterThan(colourMatch(COOL, rust) - colourMatch(COOL, blue));
  });
  it("stays within 0 and 1", () => {
    for (const s of [WARM, COOL, "rgb(60, 40, 30)"]) for (const g of ["#000000", "#FFFFFF", "#FF6A00", "#0033FF"]) {
      expect(colourMatch(s, g)).toBeGreaterThanOrEqual(0);
      expect(colourMatch(s, g)).toBeLessThanOrEqual(1);
    }
  });
});

describe("mirror shape match", () => {
  it("is full when the outlines agree and falls as they part", () => {
    expect(shapeMatch([10, 12, 14], [10, 12, 14])).toBe(1);
    expect(shapeMatch([20, 20], [10, 10])).toBeCloseTo(0.5);
  });
  it("says nothing when the photo doesn't show the body, and the match then rests on colour alone", () => {
    expect(shapeMatch([10, 12, 14, 14], [10, 0, 0, 0])).toBeNull();
    expect(matchOf(0.8, null)).toEqual({ percent: 80, colour: 80, shape: null });
    expect(matchOf(0.8, 0.5).percent).toBe(68);
  });
});

it("ranks each product once, in its best colour, best first", () => {
  const p = (id: string, ...names: string[]) => ({ id, colours: names.map((name) => ({ name, hex: "#000000" })) }) as unknown as Product;
  const scores: Record<string, number> = { red: 0.4, blue: 0.9, green: 0.95 };
  const picks = rankProducts([p("a", "red", "blue"), p("b", "green"), p("c")], (_, c) => matchOf(scores[c.name], null));
  expect(picks.map((x) => [x.product.id, x.colour])).toEqual([["b", "green"], ["a", "blue"]]);
});
