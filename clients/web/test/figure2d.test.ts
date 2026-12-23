import { describe, expect, it } from "vitest";
import { bodyAround, PROPORTION } from "@/lib/figure2d";
import type { Mask } from "@/lib/inflate";

const W = 160, H = 200, e = 100, SHOULDER = 1000;
const box = { cx: 500, w: 900, h: 1125, top: SHOULDER - 0.18 * 1125 };
const col = (x: number) => ((x - (box.cx - box.w / 2)) / box.w) * W, row = (y: number) => ((y - box.top) / box.h) * H;
/** Rectangles in photo pixels: [x0, y0, x1, y1]. */
function outline(...rects: [number, number, number, number][]): Mask {
  const inside = new Uint8Array(W * H);
  for (const [x0, y0, x1, y1] of rects) for (let y = Math.round(row(y0)); y < Math.min(H, row(y1)); y++) for (let x = Math.round(col(x0)); x < col(x1); x++) inside[y * W + x] = 1;
  return { width: W, height: H, inside };
}

describe("the body around a garment", () => {
  it("brings each arm out of its short sleeve, the hand at arm's length, the same both sides", () => {
    const tee = outline([400, 1000, 600, 1500], [330, 1000, 400, 1130], [600, 1000, 670, 1130]);
    const b = bodyAround(tee, box, SHOULDER, e);
    const [l, r] = b.arms;
    expect(l.points[0][1]).toBeLessThan(1130); // starts inside the sleeve
    expect(l.points[0][0]).toBeGreaterThan(330);
    expect(l.points[0][0]).toBeLessThan(400);
    expect(l.points[2][1]).toBeCloseTo(SHOULDER + PROPORTION.wrist * e, -2);
    const column = box.w / W; // the outline is only this fine
    expect(Math.abs(r.points[2][0] - 500 - (500 - l.points[2][0]))).toBeLessThanOrEqual(column);
  });

  it("shows only the hand below a long sleeve", () => {
    const shirt = outline([400, 1000, 600, 1500], [330, 1000, 390, 1380], [610, 1000, 670, 1380]);
    const [l] = bodyAround(shirt, box, SHOULDER, e).arms;
    expect(l.points[2][1] - 1380).toBeLessThan(0.5 * e);
  });

  it("gives a strappy dress whole arms", () => {
    const [l, r] = bodyAround(outline([420, 1000, 580, 1700]), box, SHOULDER, e).arms;
    expect(l.points[0]).toEqual([500 - 98, SHOULDER + 28]);
    expect(r.points[0][0]).toBe(598);
  });

  it("hangs the hands outside a full skirt, not behind it", () => {
    const dress = outline([400, 1000, 600, 1250], [330, 1000, 400, 1130], [600, 1000, 670, 1130], [340, 1250, 660, 1600]);
    const [l, r] = bodyAround(dress, box, SHOULDER, e).arms;
    expect(l.points[2][0]).toBeLessThan(345);
    expect(r.points[2][0]).toBeGreaterThan(655);
  });

  it("puts an ankle in each trouser hem, and legs down to the floor under a short skirt", () => {
    const trousers = bodyAround(outline([400, 1000, 600, 1500], [410, 1500, 480, 1850], [520, 1500, 590, 1850]), box, SHOULDER, e);
    expect(trousers.feet[0][0]).toBeCloseTo(439, -1);
    expect(trousers.feet[1][0]).toBeCloseTo(561, -1);
    expect(trousers.floorY).toBeGreaterThan(1850);
    const skirt = bodyAround(outline([400, 1000, 600, 1500]), box, SHOULDER, e);
    expect(skirt.feet[0][1]).toBe(SHOULDER + PROPORTION.ankle * e);
  });
});
