// The store's fourth dimension, time: how the room is lit through the day, and the guided tour's route.
// Pure functions so the scene, its controls and the tests share them.
import { BAYS, ENTRANCE, viewpoint, type Bay } from "./store";

export type TimeOfDay = "morning" | "noon" | "golden" | "night";
export const TIMES: TimeOfDay[] = ["morning", "noon", "golden", "night"];
export const TIME_LABEL: Record<TimeOfDay, string> = { morning: "Morning", noon: "Midday", golden: "Golden hour", night: "Night" };

/** Everything in the room that changes with the time of day. Colours are hex strings, intensities plain numbers. */
export type Mood = {
  sky: string; horizon: string; sun: string; sunIntensity: number;
  hemiSky: string; hemiGround: string; hemi: number;
  env: number; exposure: number; background: string;
  spot: string; spotIntensity: number; pendant: number; glow: string;
};

export const MOODS: Record<TimeOfDay, Mood> = {
  morning: { sky: "#BFD9F2", horizon: "#F6E3C8", sun: "#FFE7C4", sunIntensity: 1.1, hemiSky: "#F4F7FF", hemiGround: "#5A4636", hemi: 0.7,
    env: 0.4, exposure: 1.08, background: "#2A221D", spot: "#FFF0DA", spotIntensity: 42, pendant: 3, glow: "#FFF3DE" },
  noon: { sky: "#8EC1F0", horizon: "#E4F0FA", sun: "#FFFFFF", sunIntensity: 1.6, hemiSky: "#FFFFFF", hemiGround: "#6A5240", hemi: 0.85,
    env: 0.5, exposure: 1.12, background: "#2E2621", spot: "#FFF6EA", spotIntensity: 38, pendant: 2.5, glow: "#FFF8EC" },
  golden: { sky: "#F2A65E", horizon: "#FFD7A0", sun: "#FFB56B", sunIntensity: 1.3, hemiSky: "#FFE2BE", hemiGround: "#4A3528", hemi: 0.55,
    env: 0.32, exposure: 1.05, background: "#1C1512", spot: "#FFE2BD", spotIntensity: 52, pendant: 4.5, glow: "#FFE9C7" },
  night: { sky: "#101A33", horizon: "#2A2F52", sun: "#8DA2FF", sunIntensity: 0.15, hemiSky: "#BFC8FF", hemiGround: "#2A1E18", hemi: 0.22,
    env: 0.16, exposure: 0.98, background: "#0E0B0A", spot: "#FFD8A6", spotIntensity: 66, pendant: 7, glow: "#FFD9A8" },
};

/** Where each time sits on the day dial (0..1, wrapping). */
const DIAL: Record<TimeOfDay, number> = { morning: 0, noon: 0.25, golden: 0.5, night: 0.75 };

export function dialOf(time: TimeOfDay): number {
  return DIAL[time];
}

/** The nearest named time to a dial position. */
export function timeAt(t: number): TimeOfDay {
  const p = wrap(t);
  return TIMES.reduce((best, k) => (circular(DIAL[k], p) < circular(DIAL[best], p) ? k : best), TIMES[0]);
}

/** The mood at dial position t (0..1, wraps), blended between the two named times either side. */
export function moodAt(t: number): Mood {
  const p = wrap(t) * 4;
  const i = Math.floor(p) % 4;
  const a = MOODS[TIMES[i]], b = MOODS[TIMES[(i + 1) % 4]];
  const k = smooth(p - Math.floor(p));
  const out = {} as Record<keyof Mood, string | number>;
  for (const key of Object.keys(a) as (keyof Mood)[]) {
    const va = a[key], vb = b[key];
    out[key] = typeof va === "number" ? va + ((vb as number) - va) * k : mixHex(va, vb as string, k);
  }
  return out as Mood;
}

/** Seconds a full day takes when the clock runs on its own. */
export const DAY_SECONDS = 96;

export function mixHex(a: string, b: string, k: number): string {
  const pa = parse(a), pb = parse(b);
  return "#" + pa.map((v, i) => Math.round(v + (pb[i] - v) * k).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function parse(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}

function wrap(t: number) {
  return ((t % 1) + 1) % 1;
}

function circular(a: number, b: number) {
  const d = Math.abs(a - b);
  return Math.min(d, 1 - d);
}

function smooth(k: number) {
  return k * k * (3 - 2 * k);
}

// ---- The guided tour ----

export type TourStop = { at: Bay | "entrance"; x: number; z: number; yaw: number; /** seconds to linger */ dwell: number };

/** Entrance, then each bay in a loop round the room, then back to the door. */
export function tourStops(order: Bay[] = ["Women", "Kids", "Footwear", "Men"]): TourStop[] {
  const bays = order.filter((b) => BAYS.includes(b));
  return [
    { at: "entrance", ...ENTRANCE, dwell: 1.5 },
    ...bays.map((b) => ({ at: b, ...viewpoint(b), dwell: 4 })),
    { at: "entrance", ...ENTRANCE, dwell: 0 },
  ];
}
