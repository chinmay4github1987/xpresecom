// The walk-through boutique, in three.js. It builds the room (wood floor, panelled walls, lit department
// bays, pendant lights, plants), dresses mannequins in the products' transparent images, and handles walking
// (keys, double-click), looking (drag, cursor drift), hovering and picking. React mounts it (StoreExperience)
// and gets events back; positions and geometry come from lib/store so the layout is tested without WebGL.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Product } from "@/lib/catalog";
import {
  BAY_LAYOUT, BAYS, ENTRANCE, EYE_HEIGHT, FIGURES, ROOM, SHOULDER_RATIO,
  bayInView, clampToWalkable, dressFigure, facing, slotPositions, viewpoint,
  type Bay, type Figure,
} from "@/lib/store";

export type StoreItem = { product: Product; bay: Bay; imageUrl?: string };

export type StoreEvents = {
  onHover: (item: StoreItem | null) => void;
  onSelect: (item: StoreItem) => void;
  onBay: (bay: Bay | null) => void;
  onReady: () => void;
};

const BAY_STYLE: Record<Bay, { wall: string; sign: string }> = {
  Women: { wall: "#B88E89", sign: "WOMEN" },
  Men: { wall: "#33424F", sign: "MEN" },
  Kids: { wall: "#93AE95", sign: "KIDS" },
  Footwear: { wall: "#A9704F", sign: "FOOTWEAR" },
};
const FINISH: Record<Exclude<Bay, "Footwear">, { color: string; roughness: number }> = {
  Women: { color: "#F1EBE2", roughness: 0.32 },
  Men: { color: "#4A4A50", roughness: 0.45 },
  Kids: { color: "#E4CFAE", roughness: 0.6 },
};
const BRASS = { color: "#C9A548", metalness: 1, roughness: 0.32 };

type Pose = { x: number; z: number; yaw: number; pitch: number };

export class StoreScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.05, 60);
  private readonly raycaster = new THREE.Raycaster();
  private readonly pickables: THREE.Object3D[] = [];
  private readonly floor: THREE.Mesh;
  private readonly disposables = new Set<{ dispose: () => void }>();
  private readonly cleanups: (() => void)[] = [];
  private readonly keys = new Set<string>();
  private readonly textureLoader = new THREE.TextureLoader();

  private pose: Pose = { x: ENTRANCE.x, z: 10.4, yaw: ENTRANCE.yaw, pitch: -0.02 };
  private target: Pose = { x: ENTRANCE.x, z: ENTRANCE.z, yaw: ENTRANCE.yaw, pitch: -0.06 };
  private drift = { yaw: 0, pitch: 0 };
  private driftTarget = { yaw: 0, pitch: 0 };
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private pointer = new THREE.Vector2(2, 2);
  private hovered: StoreItem | null = null;
  private hoverAnchor = new THREE.Vector3();
  private bay: Bay | null = null;
  private lastBayCheck = 0;
  private raf = 0;
  private last = performance.now();
  private visible = true;
  private readyFired = false;

  constructor(
    private readonly container: HTMLElement,
    items: Record<Bay, StoreItem[]>,
    private readonly events: StoreEvents,
    private readonly hud: { tag: HTMLElement },
    private readonly reducedMotion = false,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.className = "store3d__canvas";
    container.prepend(this.renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.track(env);
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.32;
    this.scene.background = new THREE.Color("#1c1512");
    this.scene.fog = new THREE.Fog("#1c1512", 16, 30);

    this.floor = this.buildRoom();
    this.buildLights();
    for (const bay of BAYS) this.buildBay(bay, items[bay]);
    if (reducedMotion) Object.assign(this.pose, this.target);

    this.bindInput();
    this.resize();
    this.loop();
  }

  /** Walk to a bay's viewpoint, or back to the entrance. */
  goTo(where: Bay | "entrance") {
    const v = where === "entrance" ? ENTRANCE : viewpoint(where);
    this.target = { x: v.x, z: v.z, yaw: v.yaw, pitch: where === "entrance" ? -0.06 : -0.1 };
    if (this.reducedMotion) Object.assign(this.pose, this.target);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    for (const c of this.cleanups) c();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
      for (const m of mats) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
        m.dispose();
      }
    });
    for (const d of this.disposables) d.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  // ---------------------------------------------------------------- room

  private track<T extends { dispose: () => void }>(d: T): T {
    this.disposables.add(d);
    return d;
  }

  private std(color: string, opts: THREE.MeshStandardMaterialParameters = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });
  }

  private add(geo: THREE.BufferGeometry, mat: THREE.Material, at: [number, number, number], opts: { shadow?: boolean; receive?: boolean; rotY?: number } = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...at);
    if (opts.rotY) mesh.rotation.y = opts.rotY;
    mesh.castShadow = opts.shadow ?? false;
    mesh.receiveShadow = opts.receive ?? true;
    this.scene.add(mesh);
    return mesh;
  }

  private buildRoom(): THREE.Mesh {
    const { halfWidth: W, halfDepth: D, height: H } = ROOM;

    const wood = canvasTexture(1024, 1024, drawWood);
    wood.wrapS = wood.wrapT = THREE.RepeatWrapping;
    wood.repeat.set(9, 9);
    wood.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const floor = this.add(new THREE.PlaneGeometry(W * 2, D * 2), this.std("#ffffff", { map: wood, roughness: 0.5 }), [0, 0, 0]);
    floor.rotation.x = -Math.PI / 2;

    const rug = this.add(new THREE.CircleGeometry(3.1, 64), this.std("#ffffff", { map: canvasTexture(1024, 1024, drawRug), roughness: 1 }), [0, 0.006, 2.2]);
    rug.rotation.x = -Math.PI / 2;

    const plaster = this.std("#E8DED1", { roughness: 0.95 });
    const panel = this.std("#D5C6B3", { roughness: 0.7 });
    const brass = this.std(BRASS.color, BRASS);
    const walls: { at: [number, number, number]; rotY: number; len: number }[] = [
      { at: [0, H / 2, -D], rotY: 0, len: W * 2 },
      { at: [0, H / 2, D], rotY: Math.PI, len: W * 2 },
      { at: [-W, H / 2, 0], rotY: Math.PI / 2, len: D * 2 },
      { at: [W, H / 2, 0], rotY: -Math.PI / 2, len: D * 2 },
    ];
    for (const w of walls) {
      this.add(new THREE.PlaneGeometry(w.len, H), plaster, w.at, { rotY: w.rotY });
      // Wainscot panelling and a brass rail along the bottom metre.
      const inward = new THREE.Vector3(Math.sin(w.rotY), 0, Math.cos(w.rotY));
      const base = new THREE.Vector3(w.at[0], 0, w.at[2]).addScaledVector(inward, 0.04);
      this.add(new THREE.BoxGeometry(w.len, 1.0, 0.06), panel, [base.x, 0.5, base.z], { rotY: w.rotY });
      const rail = base.clone().addScaledVector(inward, 0.04);
      this.add(new THREE.BoxGeometry(w.len, 0.04, 0.04), brass, [rail.x, 1.02, rail.z], { rotY: w.rotY });
      for (let i = -w.len / 2 + 1; i < w.len / 2; i += 2) {
        const along = new THREE.Vector3(Math.cos(w.rotY), 0, -Math.sin(w.rotY)).multiplyScalar(i);
        const p = rail.clone().add(along);
        this.add(new THREE.BoxGeometry(1.7, 0.7, 0.02), this.std("#CBBBA6", { roughness: 0.65 }), [p.x, 0.5, p.z], { rotY: w.rotY });
      }
    }

    const ceiling = this.add(new THREE.PlaneGeometry(W * 2, D * 2), this.std("#2B2420", { roughness: 1 }), [0, H, 0]);
    ceiling.rotation.x = Math.PI / 2;
    // Recessed downlights: glowing discs in a grid.
    const glow = new THREE.MeshBasicMaterial({ color: "#FFE9C7" });
    const disc = new THREE.CircleGeometry(0.13, 24);
    for (let x = -8; x <= 8; x += 4) for (let z = -8; z <= 8; z += 4) {
      const d = this.add(disc, glow, [x, H - 0.01, z]);
      d.rotation.x = Math.PI / 2;
    }

    // Pendant lamps over the centre.
    const shade = this.std("#C9A548", { ...BRASS, side: THREE.DoubleSide });
    const bulb = new THREE.MeshBasicMaterial({ color: "#FFF1D6" });
    for (const [x, z] of [[-1.4, 1.4], [0, 2.6], [1.4, 1.4]] as const) {
      this.add(new THREE.CylinderGeometry(0.006, 0.006, 1.4, 6), brass, [x, H - 0.7, z], { receive: false });
      this.add(new THREE.ConeGeometry(0.32, 0.3, 32, 1, true), shade, [x, H - 1.5, z], { receive: false });
      this.add(new THREE.SphereGeometry(0.09, 16, 12), bulb, [x, H - 1.6, z], { receive: false });
      const lamp = new THREE.PointLight("#FFD9A8", 9, 7, 2);
      lamp.position.set(x, H - 1.7, z);
      this.scene.add(lamp);
    }

    // Centre podium with a sculptural plant, and planters by the door.
    this.add(new THREE.CylinderGeometry(1.0, 1.08, 0.42, 64), this.std("#F2EEE8", { roughness: 0.25, metalness: 0.05 }), [0, 0.21, 2.2], { shadow: true });
    this.add(new THREE.TorusGeometry(1.04, 0.018, 8, 96), brass, [0, 0.42, 2.2]).rotation.x = Math.PI / 2;
    this.plant(0, 0.42, 2.2, 0.85);
    this.plant(-4.6, 0, 8.8, 1);
    this.plant(4.6, 0, 8.8, 1);

    // Velvet ottomans in the shoe gallery and a bench in the kids' corner.
    const velvet = this.std("#6E2D3B", { roughness: 0.9 });
    this.add(new THREE.CylinderGeometry(0.42, 0.42, 0.44, 40), velvet, [1.0, 0.22, -5.6], { shadow: true });
    this.add(new THREE.CylinderGeometry(0.42, 0.42, 0.44, 40), velvet, [7.0, 0.22, -5.6], { shadow: true });
    this.add(new THREE.BoxGeometry(1.8, 0.4, 0.5), this.std("#B98B5E", { roughness: 0.6 }), [-4, 0.2, -4.6], { shadow: true });

    return floor;
  }

  private plant(x: number, y: number, z: number, scale: number) {
    const pot = this.add(new THREE.CylinderGeometry(0.28 * scale, 0.22 * scale, 0.5 * scale, 32), this.std("#3A302B", { roughness: 0.4 }), [x, y + 0.25 * scale, z], { shadow: true });
    pot.castShadow = true;
    const leaf = this.std("#3F6B45", { roughness: 0.7 });
    const leafDark = this.std("#2F5236", { roughness: 0.7 });
    const rnd = mulberry(Math.round((x + 11) * 100 + z));
    for (let i = 0; i < 14; i++) {
      const a = rnd() * Math.PI * 2, r = rnd() * 0.32 * scale, h = y + (0.6 + rnd() * 0.9) * scale;
      const s = (0.16 + rnd() * 0.14) * scale;
      // Leaves: flattened, tilted ellipsoids fanning out of the pot.
      const m = this.add(new THREE.SphereGeometry(s, 16, 10), i % 2 ? leaf : leafDark, [x + Math.cos(a) * r, h, z + Math.sin(a) * r], { shadow: true });
      m.scale.set(0.55, 1.5, 0.18);
      m.rotation.set((rnd() - 0.5) * 0.9, a, Math.cos(a) * 0.7);
    }
  }

  private buildLights() {
    this.scene.add(new THREE.HemisphereLight("#FFF4E4", "#4A3528", 0.55));
    const fill = new THREE.DirectionalLight("#FFE8CC", 0.35);
    fill.position.set(2, 6, 8);
    this.scene.add(fill);
    for (const bay of BAYS) {
      const { centre, normal } = BAY_LAYOUT[bay];
      const spot = new THREE.SpotLight("#FFE2BD", 70, 13, 0.72, 0.65, 1.6);
      spot.position.set(centre.x + normal.x * 3.6, ROOM.height - 0.2, centre.z + normal.z * 3.6);
      spot.target.position.set(centre.x, 0.8, centre.z);
      spot.castShadow = true;
      spot.shadow.mapSize.set(1024, 1024);
      spot.shadow.bias = -0.0004;
      spot.shadow.normalBias = 0.02;
      this.scene.add(spot, spot.target);
    }
  }

  // ---------------------------------------------------------------- bays

  private buildBay(bay: Bay, items: StoreItem[]) {
    const { centre, normal } = BAY_LAYOUT[bay];
    const rotY = facing(bay);
    const along = new THREE.Vector3(-normal.z, 0, normal.x);
    const back = new THREE.Vector3(centre.x, 0, centre.z).addScaledVector(new THREE.Vector3(normal.x, 0, normal.z), -1.25);
    const width = bay === "Women" || bay === "Men" ? 8.6 : 6.4;

    // Coloured backdrop with a lit cove above and the bay's name in brass letters.
    this.add(new THREE.BoxGeometry(width, 3.3, 0.12), this.std(BAY_STYLE[bay].wall, { roughness: 0.9 }), [back.x, 1.75, back.z], { rotY });
    const cove = back.clone().addScaledVector(new THREE.Vector3(normal.x, 0, normal.z), 0.1);
    this.add(new THREE.BoxGeometry(width, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: "#FFE6BF" }), [cove.x, 3.38, cove.z], { rotY });
    for (const side of [-1, 1]) {
      const p = cove.clone().addScaledVector(along, (side * width) / 2);
      this.add(new THREE.BoxGeometry(0.08, 3.3, 0.08), this.std(BRASS.color, BRASS), [p.x, 1.75, p.z], { rotY });
    }
    const signTex = canvasTexture(1024, 192, (ctx, w, h) => drawSign(ctx, w, h, BAY_STYLE[bay].sign));
    const sign = this.add(new THREE.PlaneGeometry(3.2, 0.6), new THREE.MeshStandardMaterial({ map: signTex, transparent: true, metalness: 0.6, roughness: 0.35 }), [cove.x, 2.98, cove.z], { rotY });
    sign.receiveShadow = false;

    const slots = slotPositions(bay, Math.max(items.length, 1));
    if (!items.length) {
      const soon = canvasTexture(512, 128, (ctx, w, h) => drawSign(ctx, w, h, "New arrivals soon", 44));
      this.add(new THREE.PlaneGeometry(2, 0.5), new THREE.MeshBasicMaterial({ map: soon, transparent: true }), [centre.x, 1.4, centre.z], { rotY });
      return;
    }
    items.forEach((item, i) => {
      const group = bay === "Footwear" ? this.shoeStand(item, i) : this.mannequin(FIGURES[bay], FINISH[bay], item);
      group.position.set(slots[i].x, 0, slots[i].z);
      group.rotation.y = rotY;
      group.userData.item = item;
      this.scene.add(group);
      this.pickables.push(group);
    });
  }

  private mannequin(f: Figure, finish: { color: string; roughness: number }, item: StoreItem): THREE.Group {
    const g = new THREE.Group();
    const H = f.height;
    const body = new THREE.MeshPhysicalMaterial({ color: finish.color, roughness: finish.roughness, clearcoat: 0.4, clearcoatRoughness: 0.3 });
    const metal = this.std(BRASS.color, BRASS);
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };

    // Base and stand.
    part(new THREE.CylinderGeometry(0.3, 0.32, 0.04, 40), metal, 0, 0.02);
    part(new THREE.CylinderGeometry(0.012, 0.012, H * 0.3, 8), metal, 0, H * 0.15, -0.06);

    // Torso: a lathe from hip to neck, flattened front to back.
    const shoulderY = H * SHOULDER_RATIO;
    const profile = [
      [0.001, H * 0.46], [f.hip * 0.82, H * 0.47], [f.hip, H * 0.53], [f.waist, H * 0.62], [f.chest, H * 0.71],
      [f.chest * 1.02, H * 0.76], [f.shoulder * 0.5, shoulderY - 0.02], [f.shoulder * 0.3, shoulderY + 0.02], [H * 0.028, shoulderY + 0.03], [0.001, shoulderY + 0.031],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const torso = part(new THREE.LatheGeometry(profile, 40), body, 0, 0);
    torso.scale.z = 0.66;
    part(new THREE.CylinderGeometry(H * 0.026, H * 0.03, H * 0.06, 20), body, 0, shoulderY + 0.055);
    const head = part(new THREE.SphereGeometry(H * 0.062, 32, 24), body, 0, H * 0.925);
    head.scale.set(0.86, 1.12, 0.95);

    // Arms hang slightly away from the body; legs stand together.
    const armLen = H * 0.36, armR = Math.max(0.026, H * 0.021);
    for (const side of [-1, 1]) {
      const arm = part(new THREE.CapsuleGeometry(armR, armLen, 6, 16), body, side * (f.shoulder / 2 + armR * 0.4), shoulderY - armLen / 2 - 0.02);
      arm.rotation.z = side * 0.07;
      const legLen = H * 0.42, legR = Math.max(0.04, H * 0.032);
      part(new THREE.CapsuleGeometry(legR, legLen, 6, 16), body, side * f.hip * 0.42, H * 0.045 + legLen / 2 + legR);
    }

    // The garment: the product image on a shallow curve in front of the torso, shoulders on shoulders.
    if (item.imageUrl) {
      const dress = dressFigure(f);
      const arc = 0.9;
      const radius = dress.width / arc;
      const front = f.chest * 0.66 + 0.035;
      const geo = new THREE.CylinderGeometry(radius, radius, dress.height, 32, 1, true, -arc / 2, arc);
      const map = this.textureLoader.load(item.imageUrl);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      const cloth = new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.35, roughness: 0.85 });
      const garment = new THREE.Mesh(geo, cloth);
      garment.position.set(0, dress.centreY, front - radius);
      garment.castShadow = true;
      garment.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
      g.add(garment);
    }
    g.userData.anchor = new THREE.Vector3(0, H + 0.12, 0);
    return g;
  }

  private shoeStand(item: StoreItem, i: number): THREE.Group {
    const g = new THREE.Group();
    const top = i % 2 ? 0.5 : 0.72;
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, top, 0.46), this.std("#EFE6DA", { roughness: 0.35 }));
    plinth.position.y = top / 2;
    plinth.castShadow = plinth.receiveShadow = true;
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.02, 0.48), this.std(BRASS.color, BRASS));
    lip.position.y = top;
    g.add(plinth, lip);
    if (item.imageUrl) {
      const map = this.textureLoader.load(item.imageUrl);
      map.colorSpace = THREE.SRGBColorSpace;
      const w = 1.05, h = w * 1.25;
      const shoe = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, transparent: true, alphaTest: 0.35, roughness: 0.6 }));
      // Soles sit 70% down the image, 0.2·h below its centre: rest them on the plinth.
      shoe.position.set(0, top + 0.012 + h * 0.2, 0.02);
      shoe.castShadow = true;
      shoe.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5 });
      g.add(shoe);
    }
    g.userData.anchor = new THREE.Vector3(0, top + 0.6, 0);
    return g;
  }

  // ---------------------------------------------------------------- input

  private bindInput() {
    const el = this.renderer.domElement;
    const on = <K extends keyof HTMLElementEventMap>(t: EventTarget, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      t.addEventListener(type, fn as EventListener, opts);
      this.cleanups.push(() => t.removeEventListener(type, fn as EventListener, opts));
    };

    on(el, "pointerdown", (e) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
      el.setPointerCapture(e.pointerId);
    });
    on(el, "pointermove", (e) => {
      const r = el.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      if (this.drag) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) this.drag.moved = true;
        if (this.drag.moved) {
          this.target.yaw += dx * 0.0042;
          this.target.pitch = clamp(this.target.pitch + dy * 0.0032, -0.5, 0.35);
          this.drag.x = e.clientX;
          this.drag.y = e.clientY;
        }
      } else if (e.pointerType === "mouse") {
        // The view drifts gently towards the cursor, like turning your head.
        this.driftTarget = { yaw: -this.pointer.x * 0.12, pitch: this.pointer.y * 0.06 };
      }
    });
    on(el, "pointerup", (e) => {
      const click = this.drag && !this.drag.moved;
      this.drag = null;
      if (!click) return;
      const item = this.pick(e);
      if (item) this.events.onSelect(item);
    });
    on(el, "pointerleave", () => {
      this.pointer.set(2, 2);
      this.driftTarget = { yaw: 0, pitch: 0 };
    });
    on(el, "dblclick", () => {
      // Walk to the spot on the floor that was double-clicked.
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hit = this.raycaster.intersectObject(this.floor)[0];
      if (!hit) return;
      const p = clampToWalkable({ x: hit.point.x, z: hit.point.z });
      Object.assign(this.target, p);
    });

    const keyed = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    on(this.container, "keydown", (e) => {
      if (!keyed.includes(e.code)) return;
      e.preventDefault();
      this.keys.add(e.code);
    });
    on(this.container, "keyup", (e) => this.keys.delete(e.code));
    on(this.container, "blur", () => this.keys.clear());

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(this.container);
    this.cleanups.push(() => ro.disconnect());
    const io = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; });
    io.observe(this.container);
    this.cleanups.push(() => io.disconnect());
  }

  private pick(e?: { clientX: number; clientY: number }): StoreItem | null {
    if (e) {
      const r = this.renderer.domElement.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    }
    if (Math.abs(this.pointer.x) > 1 || Math.abs(this.pointer.y) > 1) return null;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    for (const hit of this.raycaster.intersectObjects(this.pickables, true)) {
      // Skip see-through parts of a garment image.
      if (!opaqueAt(hit)) continue;
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.item) o = o.parent;
      if (o) return o.userData.item as StoreItem;
    }
    return null;
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 1 ? 72 : 58;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- frame loop

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (!this.visible || document.hidden) return;

    this.walk(dt);
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt * 3.2);
    this.pose.x += (this.target.x - this.pose.x) * k;
    this.pose.z += (this.target.z - this.pose.z) * k;
    this.pose.yaw += (this.target.yaw - this.pose.yaw) * k;
    this.pose.pitch += (this.target.pitch - this.pose.pitch) * k;
    const kd = 1 - Math.exp(-dt * 2.5);
    this.drift.yaw += (this.driftTarget.yaw - this.drift.yaw) * kd;
    this.drift.pitch += (this.driftTarget.pitch - this.drift.pitch) * kd;

    const bob = this.reducedMotion ? 0 : Math.min(Math.hypot(this.target.x - this.pose.x, this.target.z - this.pose.z), 1) * Math.sin(now / 160) * 0.015;
    this.camera.position.set(this.pose.x, EYE_HEIGHT + bob, this.pose.z);
    this.camera.rotation.set(this.pose.pitch + this.drift.pitch, this.pose.yaw + this.drift.yaw, 0, "YXZ");

    this.updateHover();
    if (now - this.lastBayCheck > 250) {
      this.lastBayCheck = now;
      const bay = bayInView(this.pose, this.pose.yaw);
      if (bay !== this.bay) {
        this.bay = bay;
        this.events.onBay(bay);
      }
    }
    this.renderer.render(this.scene, this.camera);
    if (!this.readyFired) {
      this.readyFired = true;
      this.events.onReady();
    }
  };

  private walk(dt: number) {
    if (!this.keys.size) return;
    const has = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const step = 3.2 * dt;
    const fwd = (has("KeyW", "ArrowUp") ? 1 : 0) - (has("KeyS", "ArrowDown") ? 1 : 0);
    const side = (has("KeyD") ? 1 : 0) - (has("KeyA") ? 1 : 0);
    const turn = (has("ArrowLeft") ? 1 : 0) - (has("ArrowRight") ? 1 : 0);
    this.target.yaw += turn * 1.7 * dt;
    const yaw = this.target.yaw;
    const p = clampToWalkable({
      x: this.target.x + (-Math.sin(yaw) * fwd + Math.cos(yaw) * side) * step,
      z: this.target.z + (-Math.cos(yaw) * fwd - Math.sin(yaw) * side) * step,
    });
    this.target.x = p.x;
    this.target.z = p.z;
  }

  private updateHover() {
    const item = this.drag?.moved ? null : this.pick();
    if (item !== this.hovered) {
      this.hovered = item;
      this.renderer.domElement.style.cursor = item ? "pointer" : "grab";
      this.events.onHover(item);
    }
    const tag = this.hud.tag;
    if (!item) return;
    const group = this.pickables.find((g) => g.userData.item === item);
    if (!group) return;
    this.hoverAnchor.copy(group.userData.anchor as THREE.Vector3);
    group.localToWorld(this.hoverAnchor);
    this.hoverAnchor.project(this.camera);
    const { clientWidth: w, clientHeight: h } = this.container;
    tag.style.transform = `translate(${((this.hoverAnchor.x + 1) / 2) * w}px, ${((1 - this.hoverAnchor.y) / 2) * h}px) translate(-50%, -100%)`;
  }
}

// ------------------------------------------------------------------ helpers

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/** Whether the ray hit a visible part of an image-textured mesh (transparent margins don't count). */
function opaqueAt(hit: THREE.Intersection): boolean {
  const mat = (hit.object as THREE.Mesh).material as THREE.MeshStandardMaterial;
  if (!mat?.transparent || !mat.map?.image || !hit.uv) return true;
  const img = mat.map.image as HTMLImageElement;
  if (!img.width) return false;
  const ctx = alphaProbe(img);
  if (!ctx) return true;
  const x = Math.floor(hit.uv.x * (ctx.canvas.width - 1));
  const y = Math.floor((1 - hit.uv.y) * (ctx.canvas.height - 1));
  return ctx.getImageData(x, y, 1, 1).data[3] > 60;
}

const probes = new WeakMap<HTMLImageElement, CanvasRenderingContext2D | null>();
function alphaProbe(img: HTMLImageElement): CanvasRenderingContext2D | null {
  if (probes.has(img)) return probes.get(img)!;
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    const c = document.createElement("canvas");
    c.width = 100;
    c.height = 125;
    ctx = c.getContext("2d", { willReadFrequently: true });
    ctx?.drawImage(img, 0, 0, c.width, c.height);
    ctx?.getImageData(0, 0, 1, 1); // throws if the image is cross-origin without CORS
  } catch {
    ctx = null;
  }
  probes.set(img, ctx);
  return ctx;
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Oak planks with staggered joints and a little grain. */
function drawWood(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rnd = mulberry(7);
  const rows = 8, rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 300;
    while (x < w) {
      const len = 260 + rnd() * 260;
      const tone = 0.85 + rnd() * 0.3;
      ctx.fillStyle = `rgb(${Math.round(164 * tone)}, ${Math.round(118 * tone)}, ${Math.round(80 * tone)})`;
      ctx.fillRect(x, r * rowH, len, rowH);
      ctx.strokeStyle = "rgba(60, 35, 20, 0.12)";
      for (let g = 0; g < 7; g++) {
        const y = r * rowH + rnd() * rowH;
        ctx.lineWidth = 1 + rnd() * 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(x + len / 3, y + (rnd() - 0.5) * 8, x + (2 * len) / 3, y + (rnd() - 0.5) * 8, x + len, y);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(40, 22, 12, 0.55)";
      ctx.fillRect(x, r * rowH, 2, rowH);
      x += len;
    }
    ctx.fillStyle = "rgba(40, 22, 12, 0.5)";
    ctx.fillRect(0, r * rowH, w, 2);
  }
}

/** A round wool rug with a patterned border. */
function drawRug(ctx: CanvasRenderingContext2D, w: number) {
  const c = w / 2;
  ctx.fillStyle = "#E9DCC8";
  ctx.fillRect(0, 0, w, w);
  const rings: [number, string][] = [[0.98, "#7A2E3A"], [0.9, "#E9DCC8"], [0.86, "#C9A548"], [0.84, "#EFE4D3"]];
  for (const [r, col] of rings) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(c, c, r * c, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(122, 46, 58, 0.55)";
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(c + Math.cos(a) * 0.94 * c, c + Math.sin(a) * 0.94 * c, 0.018 * c, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(201, 165, 72, 0.55)";
  ctx.lineWidth = 6;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(c + Math.cos(a) * 0.32 * c, c + Math.sin(a) * 0.32 * c, 0.2 * c, 0.07 * c, a, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawSign(ctx: CanvasRenderingContext2D, w: number, h: number, text: string, size = 120) {
  ctx.clearRect(0, 0, w, h);
  ctx.font = `600 ${size}px "Playfair Display", Georgia, serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const grad = ctx.createLinearGradient(0, h * 0.2, 0, h * 0.8);
  grad.addColorStop(0, "#F3DA92");
  grad.addColorStop(0.5, "#C9A548");
  grad.addColorStop(1, "#9C7A2C");
  ctx.fillStyle = grad;
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.letterSpacing = `${Math.round(size / 8)}px`;
  ctx.fillText(text, w / 2, h / 2);
}
