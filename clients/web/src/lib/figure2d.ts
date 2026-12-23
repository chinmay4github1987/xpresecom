// The body a garment photo is worn on in the Look Show and the smart mirror: where arms come out of the sleeves,
// where legs come out of the hem, and where the feet stand. Everything is measured in ear-spans (e): the head in the
// shopper's photo sets the scale, so head and clothes are always in proportion. Pure geometry over the outline.
import type { Mask } from "./inflate";

export type Limb = { /** centre line, from the garment outwards */ points: [number, number][]; /** half-width at each point */ widths: number[] };
export type GarmentBox = { cx: number; /** top of the photo */ top: number; w: number; h: number };
export type Body = { /** no sleeves: the shoulders show too */ bare: boolean; arms: Limb[]; hands: Limb[]; legs: Limb[]; feet: [number, number][]; floorY: number };

/** Adult proportions, in ear-spans. */
export const PROPORTION = { shoulderSeam: 2.45, neck: 0.5, wrist: 3.15, longSleeve: 2.35, hand: 0.95, ankle: 8.6 };

type Run = { from: number; to: number };

function runs(mask: Mask, row: number): Run[] {
  const out: Run[] = [];
  let from = -1;
  for (let x = 0; x <= mask.width; x++) {
    const on = x < mask.width && mask.inside[row * mask.width + x] === 1;
    if (on && from < 0) from = x;
    if (!on && from >= 0) {
      out.push({ from, to: x - 1 });
      from = -1;
    }
  }
  return out;
}

/** The arms, legs and feet around a garment whose shoulder line is at shoulderY. */
export function bodyAround(mask: Mask, box: GarmentBox, shoulderY: number, e: number): Body {
  const px = (col: number) => box.cx - box.w / 2 + ((col + 0.5) / mask.width) * box.w;
  const py = (row: number) => box.top + ((row + 0.5) / mask.height) * box.h;
  const rowAt = (y: number) => Math.round(((y - box.top) / box.h) * mask.height - 0.5);
  const clampRow = (r: number) => Math.min(mask.height - 1, Math.max(0, r));

  let last = mask.height - 1;
  while (last > 0 && !runs(mask, last).length) last--;

  const arms: Limb[] = [], hands: Limb[] = [];
  let bare = false;
  /** How far out from the centre the garment reaches between two heights: hands hang outside a full skirt, not behind it. */
  const reach = (side: number, y0: number, y1: number) => {
    let far = 0;
    for (let row = clampRow(rowAt(y0)); row <= Math.min(last, rowAt(y1)); row++) {
      const r = runs(mask, row);
      if (r.length) far = Math.max(far, side * (px(side < 0 ? r[0].from : r[r.length - 1].to) - box.cx));
    }
    return far;
  };
  const wristY = shoulderY + PROPORTION.wrist * e;
  for (const side of [-1, 1]) {
    const outer = (row: number) => {
      const r = runs(mask, row);
      if (!r.length) return null;
      const run = side < 0 ? r[0] : r[r.length - 1];
      return { edge: px(side < 0 ? run.from : run.to), inner: px(side < 0 ? run.to : run.from) };
    };
    // A sleeve ends where the outline steps sharply in from the cuff to the body.
    let cuff: { x: number; y: number; half: number } | null = null, step = 0.16 * e;
    for (let row = clampRow(rowAt(shoulderY + 0.3 * e)); row < Math.min(last - 1, rowAt(shoulderY + 4.4 * e)); row++) {
      const a = outer(row), b = outer(row + 2);
      if (!a || !b) continue;
      const inward = (b.edge - a.edge) * -side;
      if (inward <= step) continue;
      step = inward;
      const half = Math.min(Math.abs(a.edge - a.inner) / 2, 0.3 * e);
      cuff = { x: a.edge - side * half, y: py(row), half };
    }
    const joint: [number, number] = [box.cx + side * 0.98 * e, shoulderY + 0.28 * e];
    let wrist: [number, number], points: [number, number][], widths: number[];
    if (cuff) {
      // Carry on the way the sleeve points, easing towards straight down.
      const dx = cuff.x - joint[0], dy = Math.max(0.2 * e, cuff.y - joint[1]), len = Math.hypot(dx, dy);
      // A long sleeve reaches the wrist, however the photo was cut.
      const left = len > PROPORTION.longSleeve * e ? 0.15 * e : Math.max(0.22 * e, PROPORTION.wrist * e - len), lean = Math.max(-0.25, Math.min(0.25, dx / len)) * 0.6;
      const out = Math.min(cuff.x * side + 0.5 * left, box.cx * side + reach(side, cuff.y + left * 0.5, cuff.y + left + 0.6 * e) + 0.04 * e);
      const slope = left > 0.8 * e ? (Math.max(side * (cuff.x + lean * left), out) - side * cuff.x) * side / left : lean;
      const at = (d: number): [number, number] => [cuff.x + slope * d, cuff.y + d];
      wrist = at(left);
      points = [at(-0.3 * e), at(left * 0.4), wrist];
      const upper = Math.min(0.22 * e, cuff.half * 0.85);
      widths = [upper, Math.min(upper, 0.13 * e + 0.09 * e * Math.min(1, left / (2.5 * e))), 0.12 * e];
    } else {
      bare = true;
      const out = Math.min(1.9 * e, Math.max(1.3 * e, reach(side, wristY - e, wristY + 0.6 * e) + 0.04 * e));
      wrist = [box.cx + side * out, wristY];
      points = [joint, [box.cx + side * (0.45 * out + 0.6 * e), shoulderY + 1.9 * e], wrist];
      widths = [0.25 * e, 0.18 * e, 0.12 * e];
    }
    arms.push({ points, widths });
    hands.push({ points: [[wrist[0], wrist[1] - 0.06 * e], [wrist[0] + side * 0.02 * e, wrist[1] + 0.4 * e], [wrist[0] - side * 0.03 * e, wrist[1] + PROPORTION.hand * e]], widths: [0.12 * e, 0.17 * e, 0.06 * e] });
  }

  // Trousers end in two hems, one ankle in each; a skirt or dress in one, with both legs inside it.
  const hems = runs(mask, Math.max(0, last - Math.max(1, Math.round(mask.height * 0.012))));
  const pair = hems.length >= 2 ? [hems[0], hems[hems.length - 1]] : null;
  const hem = py(last), full = shoulderY + PROPORTION.ankle * e;
  const ankle = pair || hem > full - 0.4 * e ? hem + 0.12 * e : full;
  const legs: Limb[] = [], feet: [number, number][] = [];
  [-1, 1].forEach((side, i) => {
    const x = pair ? px((pair[i].from + pair[i].to) / 2) : box.cx + side * 0.42 * e;
    const from = hem - 0.5 * e, run = ankle - from;
    legs.push({
      points: [[x, from], [x + side * 0.02 * e, from + run * 0.45], [x, ankle]],
      widths: run > 1.6 * e ? [0.27 * e, 0.27 * e, 0.13 * e] : [0.15 * e, 0.14 * e, 0.13 * e],
    });
    feet.push([x + side * 0.06 * e, ankle]);
  });
  return { bare, arms, hands, legs, feet, floorY: ankle + 0.42 * e };
}
