// The Look Show: a close-up photo turned into a full-length look on a lit stage. The shopper's head is cut
// out of the photo's background, a neck in their skin tone joins it to the garment, and the garment hangs
// full length below with its shadow on the floor. Plain canvas drawing; the geometry is in lib/store.
import { bodyAround, PROPORTION, type Body, type Limb } from "@/lib/figure2d";
import { maskFrom, type Mask } from "@/lib/inflate";
import { APPAREL_FRAME, lookShowLayout, type Head } from "@/lib/store";

export const STAGE = { width: 720, height: 1080 };
const RENDER_SCALE = 2;

export type Person = {
  /** The photo with the background made transparent (or the photo itself when that failed). */
  cutout: CanvasImageSource;
  width: number;
  height: number;
  head: Head;
  /** Top of the person (hair) in photo pixels. */
  top: number;
  skin: string;
};

export type Caption = { brand: string; name: string; colour?: string; price: string };

/** Turns a person-confidence mask into the photo's alpha channel. Returns the cut-out canvas and where the person starts. */
export function cutOut(img: CanvasImageSource, width: number, height: number, mask: Float32Array | null): { canvas: HTMLCanvasElement; top: number } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, width, height);
  if (!mask || mask.length !== width * height) return { canvas, top: 0 };
  const data = ctx.getImageData(0, 0, width, height);
  let top = height;
  for (let i = 0; i < mask.length; i++) {
    // Soft edge: 0.3 → transparent, 0.7 → opaque.
    const a = Math.min(1, Math.max(0, (mask[i] - 0.3) / 0.4));
    data.data[i * 4 + 3] = Math.round(a * 255);
    if (a > 0.5) top = Math.min(top, Math.floor(i / width));
  }
  ctx.putImageData(data, 0, 0);
  return { canvas: sharpen(upscale(canvas)), top: top === height ? 0 : top };
}

/** Small photos (passport size) are enlarged twice over on the stage: upscale them smoothly first. */
function upscale(src: HTMLCanvasElement): HTMLCanvasElement {
  if (src.height >= 800) return src;
  const f = Math.min(3, Math.ceil(1000 / src.height));
  const c = document.createElement("canvas");
  c.width = src.width * f;
  c.height = src.height * f;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** Unsharp mask (3×3): restores edge crispness lost to upscaling. Alpha is left alone. */
export function sharpen(src: HTMLCanvasElement, amount = 0.6): HTMLCanvasElement {
  const ctx = src.getContext("2d", { willReadFrequently: true });
  if (!ctx) return src;
  const { width: w, height: h } = src;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data, o = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] === 0) continue;
      for (let c = 0; c < 3; c++) {
        const blur = (d[i - 4 + c] + d[i + 4 + c] + d[i - w * 4 + c] + d[i + w * 4 + c]) / 4;
        o[i + c] = d[i + c] + amount * (d[i + c] - blur);
      }
    }
  }
  img.data.set(o);
  ctx.putImageData(img, 0, 0);
  return src;
}

/** Average colour of a small patch, as a CSS colour: used to read skin tone from the cheek. */
export function samplePatch(img: CanvasImageSource, width: number, height: number, x: number, y: number, r: number): string {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, width, height);
  const x0 = Math.max(0, Math.round(x - r)), y0 = Math.max(0, Math.round(y - r));
  const w = Math.max(1, Math.min(width - x0, Math.round(2 * r))), h = Math.max(1, Math.min(height - y0, Math.round(2 * r)));
  const d = ctx.getImageData(x0, y0, w, h).data;
  let R = 0, G = 0, B = 0;
  for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; }
  const n = d.length / 4;
  return `rgb(${Math.round(R / n)}, ${Math.round(G / n)}, ${Math.round(B / n)})`;
}

function backdrop(ctx: CanvasRenderingContext2D, W: number, H: number, floorY: number) {
  const wall = ctx.createLinearGradient(0, 0, 0, H);
  wall.addColorStop(0, "#3A2C24");
  wall.addColorStop(0.7, "#1E1612");
  wall.addColorStop(1, "#120D0B");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);

  // An arched alcove with a brass edge, like the store's bays.
  const aw = W * 0.74, ax = (W - aw) / 2, ay = H * 0.06;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ax, floorY);
  ctx.lineTo(ax, ay + aw / 2);
  ctx.arc(W / 2, ay + aw / 2, aw / 2, Math.PI, 0);
  ctx.lineTo(ax + aw, floorY);
  ctx.closePath();
  const alcove = ctx.createLinearGradient(0, ay, 0, floorY);
  alcove.addColorStop(0, "#5A463A");
  alcove.addColorStop(1, "#3A2C24");
  ctx.fillStyle = alcove;
  ctx.fill();
  ctx.strokeStyle = "rgba(201, 165, 72, 0.85)";
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  // Floor: polished wood fading into the dark, with the spotlight's pool.
  const floor = ctx.createLinearGradient(0, floorY, 0, H);
  floor.addColorStop(0, "#6B4A33");
  floor.addColorStop(1, "#1A120E");
  ctx.fillStyle = floor;
  ctx.fillRect(0, floorY, W, H - floorY);
  const pool = ctx.createRadialGradient(W / 2, floorY + 18, 10, W / 2, floorY + 18, W * 0.42);
  pool.addColorStop(0, "rgba(255, 228, 180, 0.45)");
  pool.addColorStop(1, "rgba(255, 228, 180, 0)");
  ctx.fillStyle = pool;
  ctx.fillRect(0, floorY - 40, W, H - floorY + 40);
}

function spotlight(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const beam = ctx.createRadialGradient(W / 2, -H * 0.1, 20, W / 2, H * 0.35, H * 0.75);
  beam.addColorStop(0, "rgba(255, 236, 200, 0.42)");
  beam.addColorStop(0.5, "rgba(255, 236, 200, 0.12)");
  beam.addColorStop(1, "rgba(255, 236, 200, 0)");
  ctx.fillStyle = beam;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  // Vignette.
  const v = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.3, W / 2, H * 0.5, H * 0.8);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}

function caption(ctx: CanvasRenderingContext2D, W: number, H: number, c: Caption) {
  ctx.save();
  ctx.fillStyle = "#E9C97A";
  ctx.font = '600 15px "DM Sans", system-ui, sans-serif';
  ctx.letterSpacing = "4px";
  ctx.fillText("XPRESECOM · LOOK SHOW", 36, 48);
  ctx.letterSpacing = "0px";
  const g = ctx.createLinearGradient(0, H - 150, 0, H);
  g.addColorStop(0, "rgba(10, 7, 5, 0)");
  g.addColorStop(1, "rgba(10, 7, 5, 0.85)");
  ctx.fillStyle = g;
  ctx.fillRect(0, H - 150, W, 150);
  ctx.fillStyle = "#fff";
  ctx.font = '600 30px "Playfair Display", Georgia, serif';
  ctx.fillText(c.name, 36, H - 62);
  ctx.font = '400 17px "DM Sans", system-ui, sans-serif';
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText([c.brand, c.colour, c.price].filter(Boolean).join("  ·  "), 36, H - 32);
  ctx.restore();
}

/** The smart mirror's glass: a dim, cool reflection of the shop, its lights out of focus, and a polished floor. */
function mirrorGlass(ctx: CanvasRenderingContext2D, W: number, H: number, floorY: number) {
  const wall = ctx.createLinearGradient(0, 0, 0, floorY);
  wall.addColorStop(0, "#26313A");
  wall.addColorStop(0.6, "#4A565E");
  wall.addColorStop(1, "#3A444B");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (const [x, y, r, c] of [[0.12, 0.09, 60, "255, 236, 205"], [0.33, 0.06, 38, "255, 240, 215"], [0.7, 0.07, 44, "255, 238, 210"], [0.9, 0.12, 66, "255, 232, 196"], [0.06, 0.45, 120, "150, 190, 215"], [0.95, 0.5, 130, "150, 190, 215"], [0.5, 0.4, 330, "120, 160, 180"]] as const) {
    const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r);
    g.addColorStop(0, `rgba(${c}, 0.34)`);
    g.addColorStop(0.55, `rgba(${c}, 0.16)`);
    g.addColorStop(1, `rgba(${c}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  const floor = ctx.createLinearGradient(0, floorY - 10, 0, H);
  floor.addColorStop(0, "#5B5148");
  floor.addColorStop(1, "#1C1917");
  ctx.fillStyle = floor;
  ctx.fillRect(0, floorY - 10, W, H - floorY + 10);
}

/** The garment photo's outline on a coarse grid; null when it isn't a cut-out. */
export function garmentMask(img: HTMLImageElement): Mask | null {
  const c = document.createElement("canvas");
  c.width = 160;
  c.height = 200;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return maskFrom(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
}

/** Fills the current path with skin, rounded by darker edges. */
function skinFill(ctx: CanvasRenderingContext2D, skin: string, edge: number) {
  ctx.save();
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = "rgba(70, 28, 12, 0.1)";
  for (const k of [1, 0.66, 0.33]) {
    ctx.lineWidth = edge * k;
    ctx.stroke();
  }
  ctx.restore();
}

/** One limb: a smooth taper through its points. */
function limbPath(ctx: CanvasRenderingContext2D, { points: [a, b, c], widths: [wa, wb, wc] }: Limb) {
  const n = 18, left: [number, number][] = [], right: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // The parabola through all three points, and through their widths.
    const ka = 2 * (t - 0.5) * (t - 1), kb = -4 * t * (t - 1), kc = 2 * t * (t - 0.5);
    const at = (k: number) => a[k] * ka + b[k] * kb + c[k] * kc;
    const da = 4 * t - 3, db = 4 - 8 * t, dc = 4 * t - 1;
    const dx = a[0] * da + b[0] * db + c[0] * dc, dy = a[1] * da + b[1] * db + c[1] * dc, len = Math.hypot(dx, dy) || 1;
    const w = wa * ka + wb * kb + wc * kc, x = at(0), y = at(1);
    left.push([x + (dy / len) * w, y - (dx / len) * w]);
    right.push([x - (dy / len) * w, y + (dx / len) * w]);
  }
  ctx.beginPath();
  for (const [i, p] of [...left, ...right.reverse()].entries()) {
    if (i === 0) ctx.moveTo(...p);
    else ctx.lineTo(...p);
  }
  ctx.closePath();
}

/** Arms, hands, legs and feet in the shopper's skin tone; the garment goes on top. */
function drawBody(ctx: CanvasRenderingContext2D, body: Body, skin: string, e: number, cx: number, shoulderY: number) {
  for (const leg of body.legs) {
    limbPath(ctx, leg);
    skinFill(ctx, skin, 0.16 * e);
  }
  body.feet.forEach(([x, y], i) => {
    const side = i === 0 ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(x - 0.13 * e, y - 0.08 * e);
    ctx.bezierCurveTo(x - 0.2 * e, y + 0.2 * e, x - 0.2 * e, y + 0.42 * e, x + side * 0.03 * e, y + 0.42 * e);
    ctx.bezierCurveTo(x + 0.22 * e, y + 0.42 * e, x + 0.2 * e, y + 0.2 * e, x + 0.13 * e, y - 0.08 * e);
    ctx.closePath();
    skinFill(ctx, skin, 0.12 * e);
  });
  for (const limb of [...body.arms, ...body.hands]) {
    limbPath(ctx, limb);
    skinFill(ctx, skin, 0.13 * e);
  }
  if (body.bare) { // the slope from the neck, over the shoulder's round, to the armpit
    ctx.beginPath();
    ctx.moveTo(cx - 0.4 * e, shoulderY - 0.42 * e);
    for (const s of [-1, 1]) {
      const p = (x: number, y: number): [number, number] => [cx + s * x * e, shoulderY + y * e];
      if (s < 0) {
        ctx.bezierCurveTo(...p(0.5, -0.12), ...p(0.8, -0.08), ...p(1.0, -0.02));
        ctx.bezierCurveTo(...p(1.2, 0.04), ...p(1.27, 0.25), ...p(1.29, 0.6));
        ctx.lineTo(...p(0.86, 1.15));
      } else {
        ctx.lineTo(...p(0.86, 1.15));
        ctx.lineTo(...p(1.29, 0.6));
        ctx.bezierCurveTo(...p(1.27, 0.25), ...p(1.2, 0.04), ...p(1.0, -0.02));
        ctx.bezierCurveTo(...p(0.8, -0.08), ...p(0.5, -0.12), ...p(0.4, -0.42));
      }
    }
    ctx.closePath();
    ctx.fillStyle = skin;
    ctx.fill();
  }
  // Fingers: fine lines down the lower half of each hand.
  ctx.strokeStyle = "rgba(70, 28, 12, 0.28)";
  ctx.lineWidth = 0.016 * e;
  for (const { points: [, mid, tip] } of body.hands) for (const k of [-0.5, 0, 0.5]) {
    ctx.beginPath();
    ctx.moveTo(mid[0] + k * 0.13 * e, mid[1] + 0.08 * e);
    ctx.lineTo(tip[0] + k * 0.07 * e, tip[1] - (0.08 + Math.abs(k) * 0.12) * e);
    ctx.stroke();
  }
}

/** Draws the full-length look, on the lit stage, or (without a caption) in the smart mirror. The head sets the scale: the garment, and
 * the body in it, are sized and centred from it. */
export function drawLookShow(canvas: HTMLCanvasElement, person: Person, garment: HTMLImageElement | null, info: Caption | null) {
  const { width: W, height: H } = STAGE;
  // Drawn at 2× and shown at 1×, so text, edges and the face stay crisp (also on high-density screens).
  canvas.width = W * RENDER_SCALE;
  canvas.height = H * RENDER_SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const { head } = person;
  const e = head.earSpan;
  // The collar sits just under the chin and the shoulders are a set number of head-widths across, whatever the pose
  // in the photo: detected shoulders swing with a turned body or a cropped picture, the head doesn't.
  const w = (PROPORTION.shoulderSeam * e) / APPAREL_FRAME.shoulderSpan, h = w * APPAREL_FRAME.aspect;
  const shoulderY = head.chinY + PROPORTION.neck * e;
  const flat = { cx: head.cx, cy: shoulderY, w, h, angle: 0, anchorY: APPAREL_FRAME.shoulderY * h };
  const mask = garment ? garmentMask(garment) : null;
  const body = mask ? bodyAround(mask, { cx: flat.cx, top: shoulderY - flat.anchorY, w, h }, shoulderY, e) : null;
  const L = lookShowLayout(person.top, flat, STAGE, body?.floorY, info ? 0.8 : 0.7);
  if (info) backdrop(ctx, W, H, L.floorY);
  else mirrorGlass(ctx, W, H, L.floorY);

  // Floor shadow under the hem.
  const sh = ctx.createRadialGradient(W / 2, L.floorY, 4, W / 2, L.floorY, flat.w * L.scale * 0.32);
  sh.addColorStop(0, "rgba(0,0,0,0.55)");
  sh.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.translate(0, L.floorY);
  ctx.scale(1, 0.16);
  ctx.fillStyle = sh;
  ctx.fillRect(0, -W, W, 2 * W);
  ctx.restore();

  ctx.save();
  ctx.translate(L.x, L.y);
  ctx.scale(L.scale, L.scale);
  if (body) drawBody(ctx, body, person.skin, e, head.cx, shoulderY);

  // Neck and upper chest in the shopper's skin tone, so open necklines show skin, not backdrop.
  ctx.fillStyle = person.skin;
  ctx.beginPath();
  ctx.moveTo(head.cx - 0.25 * e, head.chinY - 0.3 * e);
  ctx.lineTo(head.cx + 0.25 * e, head.chinY - 0.3 * e);
  ctx.lineTo(head.cx + 0.27 * e, shoulderY - 0.12 * e);
  // Sloping shoulders, then in along the ribs: strappy and low necklines sit on a chest, and the garment hides the rest.
  ctx.bezierCurveTo(head.cx + 0.4 * e, shoulderY + 0.06 * e, head.cx + 0.92 * e, shoulderY + 0.02 * e, head.cx + 0.95 * e, shoulderY + 0.4 * e);
  ctx.quadraticCurveTo(head.cx + 0.85 * e, shoulderY + 0.8 * e, head.cx + 0.6 * e, shoulderY + 1.3 * e);
  ctx.lineTo(head.cx - 0.6 * e, shoulderY + 1.3 * e);
  ctx.quadraticCurveTo(head.cx - 0.85 * e, shoulderY + 0.8 * e, head.cx - 0.95 * e, shoulderY + 0.4 * e);
  ctx.bezierCurveTo(head.cx - 0.92 * e, shoulderY + 0.02 * e, head.cx - 0.4 * e, shoulderY + 0.06 * e, head.cx - 0.27 * e, shoulderY - 0.12 * e);
  ctx.closePath();
  ctx.fill();
  // Shade under the jaw.
  const jaw = ctx.createLinearGradient(0, head.chinY - 0.1 * e, 0, head.chinY + 0.35 * e);
  jaw.addColorStop(0, "rgba(40, 20, 10, 0.35)");
  jaw.addColorStop(1, "rgba(40, 20, 10, 0)");
  ctx.fillStyle = jaw;
  ctx.fill();

  // The head, cut out, fading out just under the chin (their own clothes stay out of the look).
  const fadeFrom = head.chinY - 0.02 * e, fadeTo = head.chinY + 0.22 * e;
  const layer = document.createElement("canvas");
  layer.width = person.width;
  layer.height = Math.min(person.height, Math.ceil(fadeTo));
  const lc = layer.getContext("2d")!;
  lc.drawImage(person.cutout, 0, 0, person.width, person.height);
  lc.globalCompositeOperation = "destination-in";
  const fade = lc.createLinearGradient(0, fadeFrom, 0, fadeTo);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  lc.fillStyle = fade;
  // Full width down to the jaw, then only the neck: the photo's own collar either side is left out.
  const jawY = head.chinY - 0.4 * e;
  lc.beginPath();
  lc.moveTo(0, 0);
  lc.lineTo(layer.width, 0);
  lc.lineTo(layer.width, jawY);
  lc.lineTo(head.cx + 0.42 * e, jawY + 0.05 * e);
  lc.lineTo(head.cx + 0.25 * e, layer.height);
  lc.lineTo(head.cx - 0.25 * e, layer.height);
  lc.lineTo(head.cx - 0.42 * e, jawY + 0.05 * e);
  lc.lineTo(0, jawY);
  lc.closePath();
  lc.fill();
  // Held upright: a tilted head on a straight body looks stuck on.
  const tilt = Math.max(-0.35, Math.min(0.35, head.tilt));
  ctx.save();
  ctx.translate(head.cx, head.chinY);
  ctx.rotate(-tilt);
  ctx.drawImage(layer, -head.cx, -head.chinY);
  ctx.restore();

  if (garment) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 18 / L.scale;
    ctx.shadowOffsetY = 6 / L.scale;
    ctx.drawImage(garment, flat.cx - flat.w / 2, flat.cy - flat.anchorY, flat.w, flat.h);
  }
  ctx.restore();

  if (info) {
    spotlight(ctx, W, H);
    caption(ctx, W, H, info);
  }
}
