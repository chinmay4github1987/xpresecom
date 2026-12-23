// What fills a real shop: scanned materials, lit alcoves, rails of hanging stock, shelves of folded knits, a wall of
// shoes, track lights, plants, and the soft shading where walls meet floors. Everything on show is the catalogue's own.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** Colour, relief and roughness maps of a scanned material in public/store, put on a material when they arrive. */
export function scanned(loader: THREE.TextureLoader, mat: THREE.MeshStandardMaterial, name: "floor" | "wall" | "velvet",
  opts: { repeat: [number, number]; relief: number; colour?: boolean; anisotropy: number; alive: () => boolean }): Promise<void> {
  const load = async (part: string, srgb: boolean) => {
    const t = await loader.loadAsync(`/store/${name}-${part}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...opts.repeat);
    t.anisotropy = opts.anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return Promise.all([opts.colour === false ? null : load("colour", true), load("normal", false), load("arm", false)]).then(([map, normalMap, arm]) => {
    if (!opts.alive()) return [map, normalMap, arm].forEach((t) => t?.dispose());
    if (map) {
      mat.map = map;
      mat.color.set("#FFFFFF");
    }
    mat.normalMap = normalMap;
    mat.normalScale.setScalar(opts.relief);
    mat.roughnessMap = arm;
    mat.aoMap = arm;
    mat.roughness = 1;
    mat.needsUpdate = true;
  }).catch(() => { /* the plain material stays */ });
}

/** Soft darkening along an edge (a floor against a wall, a wall under a ceiling): dark at its base, clear at the top. */
export function edgeShade(texture: THREE.Texture, length: number, reach: number, strength: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(length, reach);
  geo.translate(0, reach / 2, 0);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texture, color: "#0E0906", transparent: true, opacity: strength, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  m.raycast = () => {};
  return m;
}

/** The gradient edgeShade uses. */
export function shadeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(255, 255, 255, ${(1 - i / 8) ** 2.4})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export type FittingMaterials = { metal: THREE.Material; wood: THREE.Material; light: THREE.Material; cloth: THREE.MeshStandardMaterial };

function mesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, cast = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** A recessed bay in the wall: deep side returns and a pelmet, with a hidden strip of light along the top. */
export function alcove(parent: THREE.Object3D, width: number, height: number, depth: number, skin: THREE.Material, m: FittingMaterials) {
  for (const side of [-1, 1]) mesh(parent, new THREE.BoxGeometry(0.14, height, depth), skin, side * (width / 2 + 0.07), height / 2, depth / 2);
  mesh(parent, new THREE.BoxGeometry(width + 0.28, 0.16, depth), skin, 0, height + 0.08, depth / 2);
  mesh(parent, new THREE.BoxGeometry(width - 0.1, 0.02, 0.05), m.light, 0, height - 0.012, 0.12, false);
}

/** A wall-mounted hanging rail. Garments go on it with `hang`. */
export function rail(parent: THREE.Object3D, x: number, y: number, z: number, length: number, m: FittingMaterials) {
  mesh(parent, new THREE.CylinderGeometry(0.013, 0.013, length, 16).rotateZ(Math.PI / 2), m.metal, x, y, z);
  for (const side of [-1, 1]) {
    mesh(parent, new THREE.CylinderGeometry(0.01, 0.01, z, 12).rotateX(Math.PI / 2), m.metal, x + side * (length / 2 - 0.06), y, z / 2);
    mesh(parent, new THREE.CylinderGeometry(0.035, 0.035, 0.012, 20).rotateX(Math.PI / 2), m.metal, x + side * (length / 2 - 0.06), y, 0.07);
  }
}

/** A garment on a wooden hanger from a rail at (x, y, z), turned by `yaw`; `width` is its shoulder width. */
export function hang(parent: THREE.Object3D, garment: THREE.Mesh, width: number, at: [number, number, number], yaw: number, m: FittingMaterials): THREE.Group {
  const g = new THREE.Group();
  g.position.set(...at);
  g.rotation.y = yaw;
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0028, 8, 24, Math.PI * 1.4), m.metal);
  hook.position.y = -0.012;
  hook.rotation.z = -0.5;
  g.add(hook);
  mesh(g, new THREE.CylinderGeometry(0.0028, 0.0028, 0.06, 6), m.metal, 0, -0.065, 0, false);
  const half = width * 0.44;
  const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-half, -0.17, 0), new THREE.Vector3(0, -0.05, 0), new THREE.Vector3(half, -0.17, 0));
  mesh(g, new THREE.TubeGeometry(arc, 20, 0.009, 8), m.wood, 0, 0, 0, false);
  garment.position.y = -0.15; // shoulders on the hanger's
  g.add(garment);
  parent.add(g);
  return g;
}

/** A thick shelf with light under its front edge. */
export function shelf(parent: THREE.Object3D, x: number, y: number, length: number, depth: number, m: FittingMaterials) {
  mesh(parent, new RoundedBoxGeometry(length, 0.04, depth, 2, 0.006), m.wood, x, y, 0.06 + depth / 2);
  mesh(parent, new THREE.BoxGeometry(length - 0.06, 0.008, 0.012), m.light, x, y - 0.024, 0.09, false);
}

/** A neat pile of folded knitwear: each piece a soft-edged slab with a fold line, slightly out of true. Returns its
 * pieces, coloured per vertex, for `folded` to join into one mesh: a shelf holds a hundred of them. */
export function foldedStack(x: number, y: number, z: number, colours: string[], count: number, rnd: () => number): THREE.BufferGeometry[] {
  const pieces: THREE.BufferGeometry[] = [];
  let top = y;
  for (let i = 0; i < count; i++) {
    const h = 0.036 + rnd() * 0.012, colour = new THREE.Color(colours[i % colours.length]);
    const yaw = (rnd() - 0.5) * 0.05, dx = (rnd() - 0.5) * 0.012;
    for (const layer of [0, 1]) { // folded in half: two layers, the upper a touch shorter
      const geo = new RoundedBoxGeometry(0.3 - layer * 0.006, h / 2, 0.24, 2, h / 4.2);
      geo.rotateY(yaw).translate(x + dx, top + h / 4 + (layer * h) / 2, z);
      const n = geo.getAttribute("position").count, c = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) colour.toArray(c, k * 3);
      geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
      pieces.push(geo);
    }
    top += h;
  }
  return pieces;
}

export function folded(parent: THREE.Object3D, pieces: THREE.BufferGeometry[], cloth: THREE.Material) {
  if (!pieces.length) return;
  mesh(parent, mergeGeometries(pieces), cloth, 0, 0, 0);
  for (const p of pieces) p.dispose();
}

/** A ceiling track with adjustable spotlights, each aimed at a point. */
export function lightTrack(parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, heads: number, aim: (i: number) => THREE.Vector3, body: THREE.Material, lens: THREE.Material) {
  const dir = to.clone().sub(from), length = dir.length();
  const bar = mesh(parent, new THREE.BoxGeometry(length, 0.035, 0.035), body, 0, 0, 0, false);
  bar.position.copy(from).add(to).multiplyScalar(0.5);
  bar.rotation.y = -Math.atan2(dir.z, dir.x);
  for (let i = 0; i < heads; i++) {
    const head = new THREE.Group();
    head.position.copy(from).addScaledVector(dir, (i + 0.5) / heads).add(new THREE.Vector3(0, -0.13, 0));
    mesh(parent, new THREE.CylinderGeometry(0.008, 0.008, 0.13, 8), body, head.position.x, head.position.y + 0.065, head.position.z, false);
    mesh(head, new THREE.CylinderGeometry(0.045, 0.045, 0.17, 24).rotateX(Math.PI / 2), body, 0, 0, 0, false);
    mesh(head, new THREE.CircleGeometry(0.036, 24), lens, 0, 0, 0.0855, false);
    parent.add(head);
    head.lookAt(aim(i));
  }
}

/** A scanned plant from public/store, placed at each spot; copies share its geometry. It is dense, so it casts no live shadow. */
export async function plants(parent: THREE.Object3D, name: "plant-large" | "plant-small", spots: { at: [number, number, number]; scale: number; turn: number }[], alive: () => boolean): Promise<void> {
  const { scene } = await new GLTFLoader().loadAsync(`/store/${name}.glb`);
  scene.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    o.raycast = () => {};
  });
  for (const s of spots) {
    const p = scene.clone();
    p.position.set(...s.at);
    p.scale.setScalar(s.scale);
    p.rotation.y = s.turn;
    if (alive()) parent.add(p);
  }
}
