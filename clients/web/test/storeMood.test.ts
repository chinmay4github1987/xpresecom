import { describe, expect, it } from "vitest";
import { ENTRANCE, viewpoint, WALKABLE } from "@/lib/store";
import { dialOf, mixHex, moodAt, MOODS, timeAt, TIMES, tourStops } from "@/lib/storeMood";

describe("time of day", () => {
  it("is exactly each named mood at its dial position", () => {
    for (const t of TIMES) expect(moodAt(dialOf(t))).toEqual(MOODS[t]);
  });

  it("blends between neighbouring times and wraps round from night to morning", () => {
    const mid = moodAt(0.125); // halfway morning → noon
    expect(mid.hemi).toBeCloseTo((MOODS.morning.hemi + MOODS.noon.hemi) / 2, 5);
    expect(moodAt(1.25)).toEqual(moodAt(0.25));
    expect(moodAt(-0.25)).toEqual(MOODS.night);
    const lateNight = moodAt(0.99);
    expect(lateNight.sunIntensity).toBeGreaterThan(MOODS.night.sunIntensity);
    expect(lateNight.sunIntensity).toBeLessThan(MOODS.morning.sunIntensity);
  });

  it("names the nearest time on the dial", () => {
    expect(timeAt(0.3)).toBe("noon");
    expect(timeAt(0.96)).toBe("morning");
    expect(timeAt(0.7)).toBe("night");
  });

  it("mixes hex colours channel by channel", () => {
    expect(mixHex("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(mixHex("#102030", "#102030", 0.7)).toBe("#102030");
  });

  it("is darker and leans on the spotlights at night", () => {
    expect(MOODS.night.hemi).toBeLessThan(MOODS.noon.hemi);
    expect(MOODS.night.spotIntensity).toBeGreaterThan(MOODS.noon.spotIntensity);
  });
});

describe("guided tour", () => {
  it("starts and ends at the door and visits each bay's viewpoint once, all on walkable floor", () => {
    const stops = tourStops();
    expect(stops[0]).toMatchObject({ at: "entrance", x: ENTRANCE.x, z: ENTRANCE.z });
    expect(stops.at(-1)?.at).toBe("entrance");
    expect(stops.slice(1, -1).map((s) => s.at)).toEqual(["Women", "Kids", "Footwear", "Men"]);
    for (const s of stops) {
      expect(s.x).toBeGreaterThanOrEqual(WALKABLE.minX);
      expect(s.x).toBeLessThanOrEqual(WALKABLE.maxX);
      expect(s.z).toBeGreaterThanOrEqual(WALKABLE.minZ);
      expect(s.z).toBeLessThanOrEqual(WALKABLE.maxZ);
    }
    expect(stops[1]).toMatchObject(viewpoint("Women"));
  });
});
