// The Look Show: a close-up photo turned into a full-length look on a lit stage. The shopper's head is cut
// out of the photo's background, a neck in their skin tone joins it to the garment, and the garment hangs
// full length below with its shadow on the floor. Plain canvas drawing; the geometry is in lib/store.
import { lookShowLayout, type Head, type Placement } from "@/lib/store";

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

/** Draws the full-length look. `garment` is placed in photo pixels (from the shoulders). */
export function drawLookShow(canvas: HTMLCanvasElement, person: Person, place: Placement, garment: HTMLImageElement | null, info: Caption) {
  const { width: W, height: H } = STAGE;
  // Drawn at 2× and shown at 1×, so text, edges and the face stay crisp (also on high-density screens).
  canvas.width = W * RENDER_SCALE;
  canvas.height = H * RENDER_SCALE;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // Upright, and a touch narrower than the live overlay: on a full figure the live ease makes the head look small.
  const k = 0.86;
  const flat = { ...place, angle: 0, w: place.w * k, h: place.h * k, anchorY: place.anchorY * k };
  // The collar sits just under the chin: never leave more neck showing than a real one.
  const neckBase = person.head.chinY + 0.5 * person.head.earSpan;
  if (flat.cy > neckBase) flat.cy = neckBase;
  const L = lookShowLayout(person.top, flat, STAGE);
  backdrop(ctx, W, H, L.floorY);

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
  const { head } = person;
  const shoulderY = flat.cy;

  // Neck and upper chest in the shopper's skin tone, so open necklines show skin, not backdrop.
  const e = head.earSpan;
  ctx.fillStyle = person.skin;
  ctx.beginPath();
  ctx.moveTo(head.cx - 0.25 * e, head.chinY - 0.3 * e);
  ctx.lineTo(head.cx + 0.25 * e, head.chinY - 0.3 * e);
  ctx.lineTo(head.cx + 0.27 * e, shoulderY - 0.12 * e);
  ctx.quadraticCurveTo(head.cx + 0.55 * e, shoulderY - 0.04 * e, head.cx + 0.6 * e, shoulderY + 0.5 * e);
  ctx.lineTo(head.cx - 0.6 * e, shoulderY + 0.5 * e);
  ctx.quadraticCurveTo(head.cx - 0.55 * e, shoulderY - 0.04 * e, head.cx - 0.27 * e, shoulderY - 0.12 * e);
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
  ctx.drawImage(layer, 0, 0);

  if (garment) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
    ctx.shadowBlur = 18 / L.scale;
    ctx.shadowOffsetY = 6 / L.scale;
    ctx.drawImage(garment, flat.cx - flat.w / 2, flat.cy - flat.anchorY, flat.w, flat.h);
  }
  ctx.restore();

  spotlight(ctx, W, H);
  caption(ctx, W, H, info);
}
