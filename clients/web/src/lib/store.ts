// The virtual store: which bay a product is shown in, where the bays and mannequins stand in the room,
// and how a product image lines up with a body, on a mannequin and over the camera in try-on.
// Pure functions only, so the 3D scene and the try-on overlay share (and tests cover) the same geometry.
import type { Product } from "./catalog";

export type Bay = "Women" | "Men" | "Kids" | "Footwear";
export const BAYS: Bay[] = ["Women", "Men", "Kids", "Footwear"];

export const BAY_COPY: Record<Bay, { title: string; blurb: string; href: string }> = {
  Women: { title: "The Women's Salon", blurb: "Occasion dresses, handloom kurtas and easy workwear.", href: "/shop?department=Women" },
  Men: { title: "The Men's Atelier", blurb: "Tailoring, festive kurtas and weekend layers.", href: "/shop?department=Men" },
  Kids: { title: "The Kids' Corner", blurb: "Twirl-ready frocks, play denim and festive sets.", href: "/shop?department=Kids" },
  Footwear: { title: "The Shoe Gallery", blurb: "Sneakers, juttis, loafers and heels for everyone.", href: "/shop?category=Shoes" },
};

/** Shoes go to the shoe gallery whatever their department; other Women, Men and Kids pieces to their own bay. */
export function bayOf(product: Pick<Product, "department" | "category">): Bay | null {
  if (product.category === "Shoes") return "Footwear";
  return product.department === "Women" || product.department === "Men" || product.department === "Kids" ? product.department : null;
}

/** Most mannequins (or shoe stands) one bay holds. */
export const BAY_CAPACITY = 6;

export function groupByBay(products: Product[], capacity = BAY_CAPACITY): Record<Bay, Product[]> {
  const out: Record<Bay, Product[]> = { Women: [], Men: [], Kids: [], Footwear: [] };
  for (const p of products) {
    const bay = bayOf(p);
    if (bay && out[bay].length < capacity) out[bay].push(p);
  }
  return out;
}

// ---- Room layout (metres; y is up, the entrance is at +z, the camera starts there looking towards -z) ----

export const ROOM = { halfWidth: 10, halfDepth: 10, height: 4.2 };
/** Where a shopper can walk: the room less a margin in front of the displays. */
export const WALKABLE = { minX: -5.6, maxX: 5.6, minZ: -5.2, maxZ: 9 };
export const EYE_HEIGHT = 1.6;

type Vec2 = { x: number; z: number };
export type BayLayout = { centre: Vec2; /** unit vector from the display into the room */ normal: Vec2; /** distance between mannequins */ spacing: number };

export const BAY_LAYOUT: Record<Bay, BayLayout> = {
  Women: { centre: { x: -7.6, z: 0.5 }, normal: { x: 1, z: 0 }, spacing: 1.45 },
  Men: { centre: { x: 7.6, z: 0.5 }, normal: { x: -1, z: 0 }, spacing: 1.55 },
  Kids: { centre: { x: -4, z: -7.6 }, normal: { x: 0, z: 1 }, spacing: 1.1 },
  Footwear: { centre: { x: 4, z: -7.6 }, normal: { x: 0, z: 1 }, spacing: 1.05 },
};

/** Y rotation that turns a model facing +z towards the bay's normal. */
export function facing(bay: Bay): number {
  const { normal } = BAY_LAYOUT[bay];
  return Math.atan2(normal.x, normal.z);
}

/** Where the n display slots of a bay stand: in a row along the wall, centred, the ends drawn slightly forward. */
export function slotPositions(bay: Bay, count: number): Vec2[] {
  const { centre, normal, spacing } = BAY_LAYOUT[bay];
  const along = { x: -normal.z, z: normal.x };
  return Array.from({ length: count }, (_, i) => {
    const offset = (i - (count - 1) / 2) * spacing;
    const forward = Math.abs(offset) * 0.12;
    return { x: centre.x + along.x * offset + normal.x * forward, z: centre.z + along.z * offset + normal.z * forward };
  });
}

/** How far back a shopper stands to take in a whole bay: on a wide screen, and on a tall narrow one. */
export const VIEW_DISTANCE = { wide: 3.7, narrow: 5.2 };

/** Where the camera stands to take in a whole bay, and the yaw that faces it. */
export function viewpoint(bay: Bay, distance = VIEW_DISTANCE.wide): { x: number; z: number; yaw: number } {
  const { centre, normal } = BAY_LAYOUT[bay];
  const p = clampToWalkable({ x: centre.x + normal.x * distance, z: centre.z + normal.z * distance });
  return { ...p, yaw: Math.atan2(-(centre.x - p.x), -(centre.z - p.z)) };
}

/**
 * Where to stand, and how to look, for a close-up of one display. `low` and `high` are the heights to fit;
 * `aside` moves the product that share of half the screen to the left, to clear a panel on the right.
 */
export function closeUp(bay: Bay, at: Vec2, frame: { low: number; high: number }, aspect: number, aside: number) {
  const { normal } = BAY_LAYOUT[bay];
  const p = clampToWalkable({ x: at.x + normal.x * 2.1, z: at.z + normal.z * 2.1 });
  const dx = at.x - p.x, dz = at.z - p.z;
  const dist = Math.hypot(dx, dz);
  const middle = (frame.low + frame.high) / 2;
  const half = ((frame.high - frame.low) / 2) * 1.4; // room for the headline above and the controls below
  const tan = half / dist;
  return {
    ...p,
    yaw: Math.atan2(-dx, -dz) - Math.atan(aside * tan * aspect),
    pitch: -Math.atan((EYE_HEIGHT - middle) / dist),
    fov: (2 * Math.atan(tan) * 180) / Math.PI,
  };
}

export const ENTRANCE = { x: 0, z: 8.6, yaw: 0 };

export function clampToWalkable(p: Vec2): Vec2 {
  return { x: Math.min(WALKABLE.maxX, Math.max(WALKABLE.minX, p.x)), z: Math.min(WALKABLE.maxZ, Math.max(WALKABLE.minZ, p.z)) };
}

/** The bay a shopper standing at p is looking at most directly, if one is within reach. */
export function bayInView(p: Vec2, yaw: number, reach = 9): Bay | null {
  const look = { x: -Math.sin(yaw), z: -Math.cos(yaw) };
  let best: Bay | null = null;
  let bestScore = 0.55; // must be roughly in front: cos 57°
  for (const bay of BAYS) {
    const { centre } = BAY_LAYOUT[bay];
    const dx = centre.x - p.x, dz = centre.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > reach) continue;
    const score = (dx * look.x + dz * look.z) / dist;
    if (score > bestScore) { bestScore = score; best = bay; }
  }
  return best;
}

// ---- How a product image lines up with a body ----

/**
 * Apparel images are drawn on a 400×500 frame with the shoulders at y=90 and x=146…254
 * (backend/tools/generate_seed_images.py). Vendor photos with a transparent background
 * framed the same way line up too; others still show, just less precisely placed.
 */
export const APPAREL_FRAME = { shoulderY: 90 / 500, shoulderSpan: 108 / 400, aspect: 500 / 400 };
/** Footwear images: a side-view pair whose soles rest at y≈0.7, across about 55% of the width. */
export const FOOTWEAR_FRAME = { soleY: 0.7, pairSpan: 0.55, aspect: 500 / 400 };

export type Pt = { x: number; y: number };
/** A rectangle to draw the image into: translate to (cx, cy), rotate by angle, draw at (-w/2, -anchorY). */
export type Placement = { cx: number; cy: number; w: number; h: number; angle: number; anchorY: number };

/** Keep an overlay upright whichever way round the two points came. */
function upright(angle: number): number {
  if (angle > Math.PI / 2) return angle - Math.PI;
  if (angle < -Math.PI / 2) return angle + Math.PI;
  return angle;
}

/**
 * Garment over two shoulder points (pixels). Pose landmarks sit on the shoulder joints, a little inside the
 * garment's shoulder seams, hence `ease`.
 */
export function apparelPlacement(a: Pt, b: Pt, ease = 1.2): Placement {
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  const w = (span * ease) / APPAREL_FRAME.shoulderSpan;
  const h = w * APPAREL_FRAME.aspect;
  return { cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, w, h, angle: upright(Math.atan2(b.y - a.y, b.x - a.x)), anchorY: APPAREL_FRAME.shoulderY * h };
}

/** A pair of shoes under two ankle points (pixels), soles on the lower of the two heels. */
export function footwearPlacement(leftAnkle: Pt, rightAnkle: Pt, leftHeel: Pt, rightHeel: Pt): Placement {
  const span = Math.max(Math.hypot(rightAnkle.x - leftAnkle.x, rightAnkle.y - leftAnkle.y), 1);
  const w = (span * 1.6) / FOOTWEAR_FRAME.pairSpan;
  const h = w * FOOTWEAR_FRAME.aspect;
  return {
    cx: (leftAnkle.x + rightAnkle.x) / 2,
    cy: Math.max(leftHeel.y, rightHeel.y),
    w, h, angle: 0, anchorY: FOOTWEAR_FRAME.soleY * h,
  };
}

/** Body proportions of the store's mannequins (metres). */
export type Figure = { height: number; shoulder: number; chest: number; waist: number; hip: number };
export const FIGURES: Record<Exclude<Bay, "Footwear">, Figure> = {
  Women: { height: 1.74, shoulder: 0.38, chest: 0.15, waist: 0.12, hip: 0.17 },
  Men: { height: 1.84, shoulder: 0.46, chest: 0.18, waist: 0.15, hip: 0.16 },
  Kids: { height: 1.22, shoulder: 0.27, chest: 0.11, waist: 0.1, hip: 0.11 },
};
/** Shoulder height as a share of figure height. */
export const SHOULDER_RATIO = 0.815;

/** Size and position of an apparel image dressed on a figure: shoulders of the image on the figure's. */
export function dressFigure(f: Figure): { width: number; height: number; centreY: number } {
  const width = (f.shoulder * 1.12) / APPAREL_FRAME.shoulderSpan;
  const height = width * APPAREL_FRAME.aspect;
  const top = f.height * SHOULDER_RATIO + APPAREL_FRAME.shoulderY * height;
  return { width, height, centreY: top - height / 2 };
}

/** The image of the product in a colour: vendors add one per colour, in colour order. */
export function imageForColour(product: Pick<Product, "images" | "colours">, colourName?: string): string | undefined {
  const i = Math.max(0, product.colours.findIndex((c) => c.name === colourName));
  return (product.images[i] ?? product.images[0])?.url;
}

// ---- Shoulders from the face, for close-up photos ----

/**
 * Head measurements from the pose's face points. Ear-to-ear width is the steadiest scale in a close-up;
 * without both ears, eye spacing stands in (ears are about 1.75× as far apart as the eyes).
 */
export type Head = { cx: number; eyeY: number; earSpan: number; chinY: number; tilt: number };

export function headFrom(eyes: [Pt, Pt], ears: [Pt | null, Pt | null], mouth: [Pt, Pt] | null): Head {
  const [le, re] = eyes;
  const eyeSpan = Math.hypot(re.x - le.x, re.y - le.y);
  const [la, ra] = ears;
  const earSpan = la && ra ? Math.hypot(ra.x - la.x, ra.y - la.y) : eyeSpan * 1.75;
  const cx = la && ra ? (la.x + ra.x) / 2 : (le.x + re.x) / 2;
  const eyeY = (le.y + re.y) / 2;
  const mouthY = mouth ? (mouth[0].y + mouth[1].y) / 2 : eyeY + earSpan * 0.55;
  return { cx, eyeY, earSpan, chinY: mouthY + earSpan * 0.38, tilt: upright(Math.atan2(re.y - le.y, re.x - le.x)) };
}

/**
 * Where the shoulder joints are, judged from the head: 1.6 ear-spans below the eyes and 2.35 ear-spans
 * apart (measured on real passport and webcam photos, where the pose model placed both shoulders).
 */
export function shouldersFromHead(h: Head): [Pt, Pt] {
  const y = h.eyeY + 1.6 * h.earSpan;
  const half = (2.35 * h.earSpan) / 2;
  return [{ x: h.cx - half, y }, { x: h.cx + half, y }];
}

/** The detected shoulders when they are plausible for this head, otherwise ones judged from the head. */
export function chooseShoulders(detected: [Pt, Pt] | null, head: Head | null): [Pt, Pt] | null {
  if (!head) return detected;
  if (detected) {
    const span = Math.hypot(detected[1].x - detected[0].x, detected[1].y - detected[0].y);
    const below = (detected[0].y + detected[1].y) / 2 - head.eyeY;
    if (span > 1.6 * head.earSpan && span < 3.6 * head.earSpan && below > 0.8 * head.earSpan && below < 2.6 * head.earSpan) return detected;
  }
  return shouldersFromHead(head);
}

// ---- The Look Show: a full-length stage for a close-up photo ----

/** Share of an apparel image, top down, that the garment fills (the rest is transparent margin). */
const GARMENT_BOTTOM = 0.95;

/**
 * Maps photo pixels onto a portrait stage so the head (from headTop) and the whole garment fit, centred,
 * with room for a floor below: stage = offset + photo × scale. `feetY` is where the figure stands, when that is known
 * (else the hem); `share` is how much of the stage's height the figure takes.
 */
export function lookShowLayout(headTop: number, garment: Placement, stage: { width: number; height: number }, feetY?: number, share = 0.8) {
  const top = Math.min(headTop, garment.cy - garment.anchorY);
  const bottom = feetY ?? garment.cy - garment.anchorY + garment.h * GARMENT_BOTTOM;
  const contentW = garment.w * 0.8;
  const scale = Math.min((stage.height * share) / (bottom - top), (stage.width * 0.92) / contentW);
  return {
    scale,
    x: stage.width / 2 - garment.cx * scale,
    y: stage.height * 0.08 - top * scale,
    /** Stage y of the hem, where the floor shadow goes. */
    floorY: stage.height * 0.08 + (bottom - top) * scale,
  };
}
