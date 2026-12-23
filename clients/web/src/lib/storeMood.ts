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

// Shop lights stay close to white at every hour, so products keep their own colours; the time of day shows in
// the windows, the sun and how bright the room is.
export const MOODS: Record<TimeOfDay, Mood> = {
  morning: { sky: "#BFD9F2", horizon: "#F1ECE4", sun: "#FFF6EA", sunIntensity: 1.2, hemiSky: "#F4F7FF", hemiGround: "#8F8A85", hemi: 0.95,
    env: 0.5, exposure: 1.25, background: "#262423", spot: "#FFFCF7", spotIntensity: 34, pendant: 1, glow: "#FFF9F0" },
  noon: { sky: "#A9CFF2", horizon: "#EEF5FB", sun: "#FFFFFF", sunIntensity: 1.4, hemiSky: "#FFFFFF", hemiGround: "#96918B", hemi: 1.05,
    env: 0.55, exposure: 1.25, background: "#292827", spot: "#FFFFFF", spotIntensity: 32, pendant: 0.8, glow: "#FFFCF7" },
  golden: { sky: "#EDB888", horizon: "#FBE0BE", sun: "#FFDDB8", sunIntensity: 1.2, hemiSky: "#FFF6EC", hemiGround: "#7F766E", hemi: 0.8,
    env: 0.5, exposure: 1.25, background: "#221E1B", spot: "#FFF6EA", spotIntensity: 38, pendant: 2, glow: "#FFF1DE" },
  night: { sky: "#101A33", horizon: "#2A2F52", sun: "#8DA2FF", sunIntensity: 0.15, hemiSky: "#E9EAFA", hemiGround: "#524A45", hemi: 0.42,
    env: 0.45, exposure: 1.25, background: "#111010", spot: "#FFF1E0", spotIntensity: 48, pendant: 4, glow: "#FFEBD0" },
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
