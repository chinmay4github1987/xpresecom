// The store's displays: a mannequin dressed in a product photo, or a plinth with a pair of shoes on it.
// Shared by the walk-through store and the AR "view in your room" session, so both show the same thing.
import * as THREE from "three";
import { dressFigure, FIGURES, SHOULDER_RATIO, type Bay, type Figure } from "@/lib/store";

export const BRASS = { color: "#C9A548", metalness: 1, roughness: 0.32 };
export type Finish = { color: string; roughness: number };
/** Mannequin finish per bay: ivory gloss for women, graphite for men, natural wood for kids. */
export const FINISH: Record<Exclude<Bay, "Footwear">, Finish> = {
  Women: { color: "#F1EBE2", roughness: 0.32 },
  Men: { color: "#4A4A50", roughness: 0.45 },
  Kids: { color: "#E4CFAE", roughness: 0.6 },
};

/** One clock for every swaying garment: the scene advances it each frame. */
export type ClothClock = { value: number };

const std = (color: string, opts: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });

/** A product photo as a texture (it fills in when the image arrives). */
export function photoTexture(loader: THREE.TextureLoader, url: string): THREE.Texture {
  return asPhoto(loader.load(url));
}

/** The same, waiting for the image: needed before exporting a model. */
export async function loadPhoto(loader: THREE.TextureLoader, url: string): Promise<THREE.Texture> {
  return asPhoto(await loader.loadAsync(url));
}

function asPhoto(map: THREE.Texture): THREE.Texture {
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/**
 * Fabric that moves: the hem swings a little more than the shoulders, as if someone had just walked past.
 * Only the colour pass moves; the shadow keeps the garment's resting shape, which reads the same.
 */
function clothMaterial(map: THREE.Texture, clock: ClothClock | undefined, phase: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.35, roughness: 0.82, side: THREE.DoubleSide });
  if (!clock) return mat;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock;
    shader.uniforms.uPhase = { value: phase };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uPhase;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float hang = clamp(1.0 - uv.y, 0.0, 1.0);
        hang *= hang;
        float t = uTime * 1.3 + uPhase;
        transformed.x += sin(t + position.y * 3.0) * 0.012 * hang;
        transformed.z += sin(t * 0.8 + position.x * 9.0) * 0.018 * hang;`);
  };
  mat.customProgramCacheKey = () => "cloth";
  return mat;
}

export function buildMannequin(f: Figure, finish: Finish, map: THREE.Texture | undefined, clock?: ClothClock, phase = 0): THREE.Group {
  const g = new THREE.Group();
  const H = f.height;
  const body = new THREE.MeshPhysicalMaterial({ color: finish.color, roughness: finish.roughness, clearcoat: 0.5, clearcoatRoughness: 0.25, sheen: 0.2 });
  const metal = std(BRASS.color, BRASS);
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z = 0, parent: THREE.Object3D = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Base and stand stay put; the figure above them turns on the turntable (userData.turntable).
  part(new THREE.CylinderGeometry(0.3, 0.32, 0.04, 48), metal, 0, 0.02);
  const figure = new THREE.Group();
  g.add(figure);
  g.userData.turntable = figure;
  part(new THREE.CylinderGeometry(0.012, 0.012, H * 0.3, 8), metal, 0, H * 0.15, -0.06, figure);

  // Torso: a lathe from hip to neck, flattened front to back.
  const shoulderY = H * SHOULDER_RATIO;
  const profile = [
    [0.001, H * 0.46], [f.hip * 0.82, H * 0.47], [f.hip, H * 0.53], [f.waist, H * 0.62], [f.chest, H * 0.71],
    [f.chest * 1.02, H * 0.76], [f.shoulder * 0.5, shoulderY - 0.02], [f.shoulder * 0.3, shoulderY + 0.02], [H * 0.028, shoulderY + 0.03], [0.001, shoulderY + 0.031],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const torso = part(new THREE.LatheGeometry(profile, 48), body, 0, 0, 0, figure);
  torso.scale.z = 0.66;
  part(new THREE.CylinderGeometry(H * 0.026, H * 0.03, H * 0.06, 20), body, 0, shoulderY + 0.055, 0, figure);
  const head = part(new THREE.SphereGeometry(H * 0.062, 32, 24), body, 0, H * 0.925, 0, figure);
  head.scale.set(0.86, 1.12, 0.95);

  const armLen = H * 0.36, armR = Math.max(0.026, H * 0.021);
  for (const side of [-1, 1]) {
    const arm = part(new THREE.CapsuleGeometry(armR, armLen, 6, 16), body, side * (f.shoulder / 2 + armR * 0.4), shoulderY - armLen / 2 - 0.02, 0, figure);
    arm.rotation.z = side * 0.07;
    const legLen = H * 0.42, legR = Math.max(0.04, H * 0.032);
    part(new THREE.CapsuleGeometry(legR, legLen, 6, 16), body, side * f.hip * 0.42, H * 0.045 + legLen / 2 + legR, 0, figure);
  }

  // The garment: the product photo on a shallow curve in front of the torso, shoulders on shoulders.
  if (map) {
    const dress = dressFigure(f);
    const arc = 0.9;
    const radius = dress.width / arc;
    const front = f.chest * 0.66 + 0.035;
    const geo = new THREE.CylinderGeometry(radius, radius, dress.height, 32, 24, true, -arc / 2, arc);
    const garment = new THREE.Mesh(geo, clothMaterial(map, clock, phase));
    garment.position.set(0, dress.centreY, front - radius);
    garment.castShadow = true;
    garment.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
    figure.add(garment);
  }
  g.userData.anchor = new THREE.Vector3(0, H + 0.12, 0);
  return g;
}

export function buildShoeStand(map: THREE.Texture | undefined, tall: boolean): THREE.Group {
  const g = new THREE.Group();
  const top = tall ? 0.72 : 0.5;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, top, 0.46), new THREE.MeshPhysicalMaterial({ color: "#EFE6DA", roughness: 0.3, clearcoat: 0.6 }));
  plinth.position.y = top / 2;
  plinth.castShadow = plinth.receiveShadow = true;
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.02, 0.48), std(BRASS.color, BRASS));
  lip.position.y = top;
  g.add(plinth, lip);
  // The shoes sit on a slowly turning disc (userData.turntable).
  const disc = new THREE.Group();
  disc.position.y = top + 0.012;
  g.add(disc);
  g.userData.turntable = disc;
  if (map) {
    const w = 1.05, h = w * 1.25;
    const shoe = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.35, roughness: 0.55, side: THREE.DoubleSide }));
    // Soles sit 70% down the image, 0.2·h below its centre: rest them on the plinth.
    shoe.position.set(0, h * 0.2, 0.02);
    shoe.castShadow = true;
    shoe.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
    disc.add(shoe);
  }
  g.userData.anchor = new THREE.Vector3(0, top + 0.6, 0);
  return g;
}

/** The display a bay uses for a product: a shoe plinth in the shoe gallery, else that bay's mannequin. */
export function buildDisplay(bay: Bay, map: THREE.Texture | undefined, opts: { clock?: ClothClock; index?: number } = {}): THREE.Group {
  const i = opts.index ?? 0;
  return bay === "Footwear" ? buildShoeStand(map, i % 2 === 0) : buildMannequin(FIGURES[bay], FINISH[bay], map, opts.clock, i * 1.7);
}
