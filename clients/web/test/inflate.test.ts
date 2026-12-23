import { describe, expect, it } from "vitest";
import { bottomRow, inflate, maskFrom, type Mask } from "@/lib/inflate";

function draw(width: number, height: number, isInside: (x: number, y: number) => boolean): Mask {
  const inside = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) inside[y * width + x] = isInside(x, y) ? 1 : 0;
  return { width, height, inside };
}

describe("giving a product photo depth", () => {
  it("rounds a long strip into a half circle, and leaves the outside flat", () => {
    const m = draw(41, 160, (x) => x >= 11 && x <= 29); // half-width 10 to the first outside column
    const z = inflate(m);
    const row = 80 * 41;
    expect(z[row + 20]).toBeCloseTo(10, 0);
    expect(z[row + 14]).toBeCloseTo(8, 0); // √(10² − 6²)
    expect(z[row + 5]).toBe(0);
  });

  it("makes wide parts deeper than narrow ones, evenly on both sides", () => {
    // A body with two sleeves.
    const m = draw(81, 100, (x, y) => (x >= 25 && x <= 55) || (y < 60 && ((x >= 8 && x <= 15) || (x >= 65 && x <= 72))));
    const z = inflate(m);
    const at = (x: number, y: number) => z[y * 81 + x];
    expect(at(40, 40)).toBeGreaterThan(at(12, 40) * 2);
    expect(at(12, 40)).toBeCloseTo(at(68, 40), 1);
  });

  it("only takes cut-outs: a photo with its background, or an empty one, has no outline", () => {
    const px = (alpha: (i: number) => number) => Array.from({ length: 100 * 4 }, (_, i) => (i % 4 === 3 ? alpha(i >> 2) : 200));
    expect(maskFrom(px(() => 255), 10, 10)).toBeNull();
    expect(maskFrom(px(() => 0), 10, 10)).toBeNull();
    const half = maskFrom(px((i) => (i < 50 ? 255 : 0)), 10, 10);
    expect(half?.inside[0]).toBe(1);
    expect(bottomRow(half!)).toBe(4);
  });
});
