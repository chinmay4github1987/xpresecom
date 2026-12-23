// The smart mirror's match: how well a product suits the person in a photo, from two things that can be measured
// in it. Colour: how the garment's colour sits against their skin (contrast, and warm with warm or cool with cool).
// Shape: how closely the garment's outline follows theirs from shoulder to hip, when the photo shows that much.
// It is a styling guide, not a measurement of size. Pure functions, computed on the shopper's device.
import type { Product } from "./catalog";

type Lab = { L: number; a: number; b: number };

export function labOf(colour: string): Lab {
  const hex = colour.match(/^#([0-9a-f]{6})$/i);
  const rgb = hex ? [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) : (colour.match(/\d+/g) ?? ["128", "128", "128"]).slice(0, 3).map(Number);
  const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return { L: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Where skin tones turn from cool (pink) to warm (golden): the balance of yellow to red in Lab, in degrees. */
const NEUTRAL_SKIN_HUE = 55;

/** 0..1. Half is contrast (a garment too close to the skin's own colour washes it out), half is undertone. */
export function colourMatch(skin: string, garment: string): number {
  const s = labOf(skin), g = labOf(garment);
  const contrast = clamp01(Math.hypot(s.L - g.L, s.a - g.a, s.b - g.b) / 55);
  const skinWarmth = Math.max(-1, Math.min(1, ((Math.atan2(s.b, s.a) * 180) / Math.PI - NEUTRAL_SKIN_HUE) / 15));
  // Yellow-red garments are warm, blue ones cool; greys, blacks and whites are neither, and go with everyone.
  const garmentWarmth = Math.max(-1, Math.min(1, (g.b + g.a * 0.3) / 35));
  const undertone = 0.8 + 0.2 * skinWarmth * garmentWarmth - 0.15 * Math.abs(skinWarmth - garmentWarmth) * Math.abs(garmentWarmth);
  return clamp01(0.5 * contrast + 0.5 * undertone);
}

/**
 * 0..1 from the widths of the garment and of the person at the same heights, shoulder to hip (0 = not visible
 * there). Null when the photo shows too little of the body to compare.
 */
export function shapeMatch(garment: number[], body: number[]): number | null {
  let sum = 0, seen = 0, wanted = 0;
  for (let i = 0; i < garment.length; i++) {
    if (garment[i] <= 0) continue;
    wanted++;
    if (!(body[i] > 0)) continue;
    seen++;
    sum += 1 - Math.min(1, Math.abs(garment[i] - body[i]) / Math.max(garment[i], body[i]));
  }
  return wanted === 0 || seen < wanted * 0.8 ? null : sum / seen;
}

export type Match = { /** 0..100 */ percent: number; colour: number; shape: number | null };

export function matchOf(colour: number, shape: number | null): Match {
  const pct = (v: number) => Math.round(v * 100);
  return { percent: pct(shape === null ? colour : 0.6 * colour + 0.4 * shape), colour: pct(colour), shape: shape === null ? null : pct(shape) };
}

export type MirrorPick = { product: Product; colour: string; match: Match };

/** Each product in the colour that suits the shopper most, best match first. */
export function rankProducts(products: Product[], score: (product: Product, colour: Product["colours"][number], index: number) => Match): MirrorPick[] {
  return products
    .filter((p) => p.colours.length > 0)
    .map((product) => product.colours
      .map((c, i) => ({ product, colour: c.name, match: score(product, c, i) }))
      .reduce((best, x) => (x.match.percent > best.match.percent ? x : best)))
    .sort((a, b) => b.match.percent - a.match.percent);
}
