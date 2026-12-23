// The store's displays: a mannequin wearing a product, or a plinth with a pair of shoes on it. The products are
// solid: lib/inflate gives each cut-out photo a front, sides and a back, and clothes are draped over the body.
// Shared by the walk-through store and the AR "view in your room" session, so both show the same thing.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { bottomRow, inflate, maskFrom, type Mask } from "@/lib/inflate";
import { APPAREL_FRAME, dressFigure, FOOTWEAR_FRAME, FIGURES, SHOULDER_RATIO, type Bay, type Figure } from "@/lib/store";

export const BRASS = { color: "#B99C68", metalness: 1, roughness: 0.3 };
export type Finish = { color: string; roughness: number };
/** Mannequin finish per bay: warm ivory for women, graphite for men, natural wood for kids. */
export const FINISH: Record<Exclude<Bay, "Footwear">, Finish> = {
  Women: { color: "#D8CFC3", roughness: 0.48 },
  Men: { color: "#3C3C41", roughness: 0.5 },
  Kids: { color: "#CDB48E", roughness: 0.6 },
};

/** One clock for every swaying garment: the scene advances it each frame. */
export type ClothClock = { value: number };

const std = (color: string, opts: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });

/** A product photo as a texture, once its image has arrived. */
export async function loadPhoto(loader: THREE.TextureLoader, url: string): Promise<THREE.Texture> {
  const map = await loader.loadAsync(url);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** The product's material. With a clock the hem swings a little more than the shoulders, as if someone had just
 * walked past; only the colour pass moves, the shadow keeps the resting shape, which reads the same. */
function photoMaterial(map: THREE.Texture, roughness: number, sway?: { clock: ClothClock; phase: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, alphaToCoverage: true, roughness, side: THREE.DoubleSide });
  if (!sway) return mat;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sway.clock;
    shader.uniforms.uPhase = { value: sway.phase };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uPhase;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float hang = clamp(1.0 - uv.y, 0.0, 1.0);
        hang *= hang;
        float t = uTime * 1.3 + uPhase;
        transformed.x += sin(t + position.y * 3.0) * 0.006 * hang;
        transformed.z += sin(t * 0.8) * 0.006 * hang;`);
  };
  mat.customProgramCacheKey = () => "cloth";
  return mat;
}

/** Displays use the fine grid; stock on rails and shelves, seen from further off, the coarse one. */
const FINE = { width: 120, height: 150 }, COARSE = { width: 64, height: 80 };

/** The photo's outline on the grid, or null if it can't be read or isn't a cut-out. */
function outlineOf(map: THREE.Texture, grid = FINE): Mask | null {
  try {
    const c = document.createElement("canvas");
    c.width = grid.width;
    c.height = grid.height;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(map.image as CanvasImageSource, 0, 0, c.width, c.height);
    return maskFrom(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  } catch {
    return null; // cross-origin image without CORS
  }
}

type ShellOptions = {
  /** Photo position (0..1 across, 0..1 down) to metres. */
  place: (u: number, v: number) => [number, number];
  /** Metres of half-thickness per grid cell of it: below 1:1 for clothes, which hang flatter than a balloon. */
  depth: number;
  /** Half-depth of whatever the product is worn over at a point: the shell never dips under it. */
  over?: (x: number, y: number) => number;
};

/** A closed shell in the outline's shape: the photo on the front, mirrored through to the back. */
function shell(mask: Mask, { place, depth, over }: ShellOptions): THREE.BufferGeometry {
  const { width: w, height: h, inside } = mask;
  const thick = inflate(mask);
  // Settle the shell over the body, then soften it: the outline is a staircase at grid scale and would show as ragged sides.
  let deep = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (inside[i]) deep[i] = Math.max(thick[i] * depth, over?.(...place((x + 0.5) / w, (y + 0.5) / h)) ?? 0);
  }
  for (let pass = 0; pass < 2; pass++) {
    const soft = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += deep[(y + dy) * w + x + dx];
      soft[y * w + x] = sum / 9;
    }
    deep = soft;
  }
  const index = new Int32Array(w * h).fill(-1);
  const pos: number[] = [], uv: number[] = [], tri: number[] = [];
  let n = 0;
  const isIn = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && inside[y * w + x] === 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // Inside points and the ring just outside, where the photo's soft edge is.
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) near = isIn(x + dx, y + dy);
    if (!near) continue;
    const u = (x + 0.5) / w, v = (y + 0.5) / h;
    const [px, py] = place(u, v);
    pos.push(px, py, deep[y * w + x]);
    uv.push(u, 1 - v);
    index[y * w + x] = n++;
  }
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const a = index[y * w + x], b = index[y * w + x + 1], c = index[(y + 1) * w + x], d = index[(y + 1) * w + x + 1];
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;
    tri.push(a, c, b, b, c, d, a + n, b + n, c + n, b + n, d + n, c + n);
  }
  const front = pos.length;
  for (let i = 0; i < front; i += 3) pos.push(pos[i], pos[i + 1], -pos[i + 2]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv.concat(uv), 2));
  geo.setIndex(tri);
  geo.computeVertexNormals();
  // The photo already carries its own shading: ease the normals towards the viewer so it isn't shaded twice.
  const normal = geo.getAttribute("normal") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < normal.count; i++) {
    v.fromBufferAttribute(normal, i);
    v.z += i < n ? 0.7 : -0.7;
    v.normalize();
    normal.setXYZ(i, v.x, v.y, v.z);
  }
  return geo;
}

function productMesh(geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: mat.map, alphaTest: 0.5 });
  return mesh;
}

/** A smooth lathe through [radius, height] points. */
function turned(points: [number, number][], around = 56): THREE.LatheGeometry {
  const curve = new THREE.SplineCurve(points.map(([r, y]) => new THREE.Vector2(r, y)));
  return new THREE.LatheGeometry(curve.getPoints(56).map((p) => new THREE.Vector2(Math.max(0.0005, p.x), p.y)), around);
}

/** Bodies are this deep for their width. */
const FLATTEN = 0.64;

function torsoProfile(f: Figure): [number, number][] {
  const H = f.height, s = H * SHOULDER_RATIO;
  return [
    [0.001, H * 0.45], [f.hip * 0.6, H * 0.455], [f.hip * 0.97, H * 0.5], [f.hip, H * 0.535], [f.waist * 1.06, H * 0.6], [f.waist, H * 0.635],
    [f.chest * 0.98, H * 0.71], [f.chest * 1.06, H * 0.75], [f.shoulder * 0.45, s - H * 0.03], [f.shoulder * 0.38, s - H * 0.008],
    [f.shoulder * 0.22, s + H * 0.012], [H * 0.032, s + H * 0.03], [H * 0.028, s + H * 0.055], [H * 0.029, s + H * 0.085],
  ];
}

/** Half-depth of the torso at (x, y) in figure space, 0 beside it and on the neck: what a garment is draped over. */
function torsoDepth(f: Figure): (x: number, y: number) => number {
  const profile = torsoProfile(f);
  const top = f.height * (SHOULDER_RATIO + 0.012);
  return (x, y) => {
    if (y > top) return 0;
    const i = profile.findIndex(([, py]) => py > y);
    if (i <= 0) return 0;
    const [r0, y0] = profile[i - 1], [r1, y1] = profile[i];
    const r = r0 + ((r1 - r0) * (y - y0)) / (y1 - y0) + 0.008;
    return Math.abs(x) < r ? FLATTEN * Math.sqrt(r * r - x * x) + 0.006 : 0;
  };
}

/** An abstract shop mannequin: turned torso with shoulder caps, an egg-shaped head, legs and feet, on a brass disc. */
export function buildMannequin(f: Figure, finish: Finish): THREE.Group {
  const g = new THREE.Group();
  const H = f.height;
  const body = new THREE.MeshPhysicalMaterial({ color: finish.color, roughness: finish.roughness, clearcoat: 0.2, clearcoatRoughness: 0.45 });
  const metal = std(BRASS.color, BRASS);
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z = 0, parent: THREE.Object3D = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // The base stays put; the figure above it turns on the turntable (userData.turntable).
  part(turned([[0.001, 0], [0.29, 0], [0.3, 0.006], [0.295, 0.016], [0.28, 0.02], [0.001, 0.02]], 72), metal, 0, 0);
  const figure = new THREE.Group();
  g.add(figure);
  g.userData.turntable = figure;

  const torso = part(turned(torsoProfile(f)), body, 0, 0, 0, figure);
  torso.scale.z = FLATTEN;
  const limbs = [torso];
  const head = part(turned([[0.001, -0.074], [0.02, -0.072], [0.036, -0.052], [0.047, -0.012], [0.05, 0.02], [0.042, 0.052], [0.022, 0.07], [0.001, 0.0745]].map(([r, y]): [number, number] => [r * H, y * H])), body, 0, H * 0.925, H * 0.006, figure);
  head.scale.set(0.9, 1, 1.12);
  head.rotation.x = 0.05;

  const thigh = f.hip * 0.43;
  for (const side of [-1, 1]) {
    const x = side * f.hip * 0.47;
    limbs.push(part(turned([[thigh * 0.9, H * 0.5], [thigh, H * 0.46], [thigh * 0.72, H * 0.32], [thigh * 0.6, H * 0.275], [thigh * 0.64, H * 0.2], [thigh * 0.4, H * 0.09], [thigh * 0.38, H * 0.05], [thigh * 0.44, H * 0.025], [0.001, H * 0.018]], 32), body, x, 0, 0, figure));
    const foot = part(new THREE.CapsuleGeometry(thigh * 0.42, H * 0.075, 8, 20), body, x, 0.02 + thigh * 0.24, H * 0.036, figure);
    foot.rotation.set(Math.PI / 2, 0, -side * 0.14);
    foot.scale.z = 0.6;
  }
  g.userData.limbs = limbs;
  g.userData.anchor = new THREE.Vector3(0, H + 0.12, 0);
  g.userData.frame = { low: 0, high: H };
  g.userData.footprint = { y: 0.004, width: 1.0, depth: 1.0 };
  return g;
}

/** Puts a garment on a mannequin: shoulders on shoulders, draped over the torso, the hem clear of the floor. */
function dressMannequin(g: THREE.Group, f: Figure, map: THREE.Texture, sway?: { clock: ClothClock; phase: number }) {
  const figure = g.userData.turntable as THREE.Object3D;
  const dress = dressFigure(f);
  const mask = outlineOf(map);
  if (!mask) {
    // A photo with its background still in: hang it as a gently curved panel in front of the body.
    const arc = 0.9, radius = dress.width / arc;
    const panel = productMesh(new THREE.CylinderGeometry(radius, radius, dress.height, 32, 24, true, -arc / 2, arc), photoMaterial(map, 0.82));
    panel.position.set(0, dress.centreY, f.chest * FLATTEN + 0.035 - radius);
    figure.add(panel);
    return;
  }
  const shoulderY = f.height * SHOULDER_RATIO;
  const hem = (bottomRow(mask) + 1) / mask.height;
  const drop = (hem - APPAREL_FRAME.shoulderY) * dress.height;
  // Photos aren't all to one scale: a piece longer than the figure is taken up so it doesn't go through the floor.
  const takeUp = Math.min(1, (shoulderY - 0.05) / drop);
  const geo = shell(mask, {
    place: (u, v) => {
      const down = (v - APPAREL_FRAME.shoulderY) * dress.height;
      return [(u - 0.5) * dress.width, shoulderY - (down > 0 ? down * takeUp : down)];
    },
    depth: (dress.width / mask.width) * 0.62,
    over: torsoDepth(f),
  });
  figure.add(productMesh(geo, photoMaterial(map, 0.82, sway)));
  // Slim the body where it is covered, so it can't show through where the garment's front and back meet.
  for (const limb of g.userData.limbs as THREE.Mesh[]) {
    const p = limb.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const down = shoulderY - p.getY(i);
      const v = APPAREL_FRAME.shoulderY + (down > 0 ? down / takeUp : down) / dress.height;
      const col = Math.floor(((p.getX(i) + limb.position.x) / dress.width + 0.5) * mask.width), row = Math.floor(v * mask.height);
      if (col < 0 || row < 0 || col >= mask.width || row >= mask.height || !mask.inside[row * mask.width + col]) continue;
      p.setX(i, p.getX(i) * 0.6);
      p.setZ(i, p.getZ(i) * 0.6);
    }
    p.needsUpdate = true;
  }
}

export function buildShoeStand(tall: boolean): THREE.Group {
  const g = new THREE.Group();
  const top = tall ? 0.86 : 0.66;
  const plinth = new THREE.Mesh(new RoundedBoxGeometry(0.66, top, 0.46, 4, 0.012), new THREE.MeshPhysicalMaterial({ color: "#CFC5B8", roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4 }));
  plinth.position.y = top / 2;
  plinth.castShadow = plinth.receiveShadow = true;
  const lip = new THREE.Mesh(new RoundedBoxGeometry(0.68, 0.016, 0.48, 3, 0.006), std(BRASS.color, BRASS));
  lip.position.y = top;
  lip.receiveShadow = true;
  g.add(plinth, lip);
  // The shoes sit on a slowly turning disc (userData.turntable).
  const disc = new THREE.Group();
  disc.position.y = top + 0.009;
  g.add(disc);
  g.userData.turntable = disc;
  g.userData.anchor = new THREE.Vector3(0, top + 0.45, 0);
  g.userData.frame = { low: top - 0.2, high: top + 0.4 };
  g.userData.footprint = { y: 0.004, width: 1.15, depth: 0.95 };
  g.userData.shoeShadow = { y: top + 0.011, width: 0.62, depth: 0.3 };
  return g;
}

/** A garment as it hangs on a rail, flatter than when worn, its shoulder line at the origin. Null without a cut-out photo. */
export function hangingGarment(map: THREE.Texture, bay: Exclude<Bay, "Footwear">): THREE.Mesh | null {
  const mask = outlineOf(map, COARSE);
  if (!mask) return null;
  const { width, height } = dressFigure(FIGURES[bay]);
  return productMesh(shell(mask, {
    place: (u, v) => [(u - 0.5) * width, -(v - APPAREL_FRAME.shoulderY) * height],
    depth: (width / mask.width) * 0.3,
  }), photoMaterial(map, 0.85));
}

/** A pair of shoes for a wall shelf, soles at the origin. Null without a cut-out photo. */
export function shelfShoes(map: THREE.Texture): THREE.Mesh | null {
  const mask = outlineOf(map, COARSE);
  return mask && productMesh(shoeShell(mask, 0.52), photoMaterial(map, 0.55));
}

function shoeShell(mask: Mask, w: number): THREE.BufferGeometry {
  const h = w * FOOTWEAR_FRAME.aspect, sole = (bottomRow(mask) + 1) / mask.height;
  return shell(mask, { place: (u, v) => [(u - 0.5) * w, (sole - v) * h], depth: (w / mask.width) * 0.8 });
}

function placeShoes(g: THREE.Group, map: THREE.Texture) {
  const disc = g.userData.turntable as THREE.Object3D;
  const w = 0.76, h = w * FOOTWEAR_FRAME.aspect;
  const mask = outlineOf(map);
  if (!mask) {
    const panel = productMesh(new THREE.PlaneGeometry(w * 0.6, h * 0.6), photoMaterial(map, 0.55));
    panel.position.y = h * 0.3;
    disc.add(panel);
    return;
  }
  disc.add(productMesh(shoeShell(mask, w), photoMaterial(map, 0.55)));
}

/** The display a bay uses, before its product is on it: a shoe plinth in the shoe gallery, else that bay's mannequin. */
export function buildDisplay(bay: Bay, index = 0): THREE.Group {
  return bay === "Footwear" ? buildShoeStand(index % 2 === 0) : buildMannequin(FIGURES[bay], FINISH[bay]);
}

/** Puts the product on a display made by buildDisplay for the same bay. */
export function putOnDisplay(g: THREE.Group, bay: Bay, map: THREE.Texture, sway?: { clock: ClothClock; phase: number }) {
  if (bay === "Footwear") placeShoes(g, map);
  else dressMannequin(g, FIGURES[bay], map, sway);
}
