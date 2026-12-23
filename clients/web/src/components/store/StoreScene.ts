// The walk-through boutique, in three.js, in "5D": the three dimensions of the room, time (the light moves
// from morning to night through windows and skylights, mannequins turn, fabric sways, dust drifts, a guided
// tour walks you round) and the senses (spatial sound per department, sparkles and a chime on picking).
// It builds the room, dresses the displays (./displays) in the products' photos, and handles walking (keys,
// double-click), looking (drag, cursor drift), hovering and picking. React mounts it (StoreExperience) and gets
// events back; positions, geometry and lighting come from lib/store and lib/storeMood so they are tested without WebGL.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { apiAssetUrl } from "@/lib/api/client";
import type { Product } from "@/lib/catalog";
import {
  BAY_LAYOUT, BAYS, ENTRANCE, EYE_HEIGHT, ROOM, VIEW_DISTANCE,
  bayInView, clampToWalkable, closeUp, facing, imageForColour, slotPositions, viewpoint, FIGURES,
  type Bay,
} from "@/lib/store";
import { DAY_SECONDS, dialOf, moodAt, timeAt, tourStops, type Mood, type TimeOfDay, type TourStop } from "@/lib/storeMood";
import { BRASS, buildDisplay, hangingGarment, loadPhoto, putOnDisplay, shelfShoes, type ClothClock } from "./displays";
import { alcove, edgeShade, folded, foldedStack, hang, lightTrack, plants, rail, scanned, shadeTexture, shelf, type FittingMaterials } from "./fittings";
import { StoreAudio } from "./storeAudio";

export type StoreItem = { product: Product; bay: Bay; imageUrl?: string };
export type Quality = "standard" | "high";

export type StoreEvents = {
  onHover: (item: StoreItem | null) => void;
  onSelect: (item: StoreItem) => void;
  onBay: (bay: Bay | null) => void;
  /** The smart mirror was clicked. */
  onMirror: () => void;
  onReady: () => void;
  onTime?: (time: TimeOfDay) => void;
  onTour?: (active: boolean) => void;
};

const BAY_STYLE: Record<Bay, { wall: string; sign: string }> = {
  Women: { wall: "#A98580", sign: "WOMEN" },
  Men: { wall: "#33424F", sign: "MEN" },
  Kids: { wall: "#93AE95", sign: "KIDS" },
  Footwear: { wall: "#96694F", sign: "FOOTWEAR" },
};

type Pose = { x: number; z: number; yaw: number; pitch: number };

export class StoreScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(58, 1, 0.05, 60);
  private readonly raycaster = new THREE.Raycaster();
  private readonly pickables: THREE.Object3D[] = [];
  private readonly floor: THREE.Mesh;
  private readonly mirror = new THREE.Group();
  private mirrorGlass!: Reflector;
  private mirrorStill!: THREE.Mesh;
  private scanLine!: THREE.Mesh;
  private readonly disposables = new Set<{ dispose: () => void }>();
  private readonly cleanups: (() => void)[] = [];
  private readonly keys = new Set<string>();
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly clock: ClothClock = { value: 0 };

  // Lights and surfaces the time of day drives.
  private hemi!: THREE.HemisphereLight;
  private sun!: THREE.DirectionalLight;
  private readonly spots: THREE.SpotLight[] = [];
  private readonly pendants: THREE.PointLight[] = [];
  private readonly glows: THREE.MeshBasicMaterial[] = [];
  private readonly windows: THREE.Mesh[] = [];
  private readonly beams: THREE.MeshBasicMaterial[] = [];
  private dust!: THREE.Points;
  private sprite!: THREE.Texture;
  private shadowSprite?: THREE.Texture;
  private sparkles: { points: THREE.Points; velocity: Float32Array; age: number } | null = null;

  private pose: Pose = { x: ENTRANCE.x, z: 10.4, yaw: ENTRANCE.yaw, pitch: -0.02 };
  private target: Pose = { x: ENTRANCE.x, z: ENTRANCE.z, yaw: ENTRANCE.yaw, pitch: -0.06 };
  private drift = { yaw: 0, pitch: 0 };
  private driftTarget = { yaw: 0, pitch: 0 };
  private drag: { x: number; y: number; moved: boolean } | null = null;
  private pointer = new THREE.Vector2(2, 2);
  private hovered: StoreItem | null = null;
  private hoveredObject: THREE.Object3D | null = null;
  private hoverAnchor = new THREE.Vector3();
  private bay: Bay | null = null;
  private lastBayCheck = 0;
  private lastHover = 0;
  private frame = 0;
  /** Average frame time (ms), which sets how many pixels are drawn. */
  private pace = 16;
  private pixels = 1;
  private raf = 0;
  private last = performance.now();
  private visible = true;
  private readyFired = false;

  private dial = dialOf("noon");
  private dialTarget: number | null = null;
  private autoTime = false;
  private time: TimeOfDay = "noon";
  private motion: boolean;
  private turn = 0; // 0..1, how far the turntables are running
  private tour: { stops: TourStop[]; index: number; dwell: number } | null = null;
  private audio: StoreAudio | null = null;
  private composer: EffectComposer | null = null;
  private roomEnv: THREE.WebGLRenderTarget | null = null;
  private baseFov = 58;
  /** Set while looking at one product up close; the lens narrows to its fov. */
  private closeUpFov: number | null = null;
  private disposed = false;
  private fit!: FittingMaterials;
  private readonly maxAnisotropy: number;

  constructor(
    private readonly container: HTMLElement,
    items: Record<Bay, StoreItem[]>,
    private readonly events: StoreEvents,
    private readonly hud: { tag: HTMLElement },
    private readonly reducedMotion = false,
    quality: Quality = "standard",
  ) {
    this.motion = !reducedMotion;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false; // see the frame loop
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping; // keeps product colours true
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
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
    this.buildWindows();
    this.buildLights();
    for (const bay of BAYS) this.buildBay(bay, items[bay]);
    this.buildDust();
    this.applyMood(moodAt(this.dial));
    this.captureReflections();
    if (reducedMotion) Object.assign(this.pose, this.target);

    this.bindInput();
    this.setQuality(quality);
    this.loop();
  }

  /** Walk to a bay's viewpoint, or back to the entrance. */
  goTo(where: Bay | "entrance") {
    this.stopTour();
    this.closeUpFov = null;
    this.walkTo(where);
  }

  /** Step up to one product's display, or (null) back to its bay. */
  focusOn(productId: string | null) {
    if (productId === null) {
      if (this.closeUpFov === null) return;
      this.closeUpFov = null;
      if (this.bay) this.walkTo(this.bay);
      return;
    }
    const group = this.pickables.find((g) => (g.userData.item as StoreItem).product.id === productId);
    if (!group) return;
    this.stopTour();
    const wide = this.container.clientWidth > 760;
    const { bay } = group.userData.item as StoreItem;
    const v = closeUp(bay, group.position, group.userData.frame as { low: number; high: number }, this.camera.aspect, wide ? 0.2 : 0);
    this.closeUpFov = v.fov;
    this.target = { x: v.x, z: v.z, yaw: v.yaw, pitch: v.pitch };
    if (this.reducedMotion) Object.assign(this.pose, this.target);
  }

  /** Set the time of day (the light glides there), or let the day run on its own. */
  setTime(time: TimeOfDay | "auto") {
    if (time === "auto") {
      this.autoTime = true;
      this.dialTarget = null;
      return;
    }
    this.autoTime = false;
    this.dialTarget = dialOf(time);
    if (this.reducedMotion) this.dial = this.dialTarget;
  }

  /** Turntables, swaying fabric and drifting dust on or off. */
  setMotion(on: boolean) {
    this.motion = on;
  }

  /** "high": multisampled HDR with a trace of bloom, sharper shadows and pixels; "standard": a plain render for slower devices. */
  setQuality(q: Quality) {
    const high = q === "high";
    for (const s of this.spots) {
      const size = high ? 2048 : 1024;
      if (s.shadow.mapSize.x !== size) {
        s.shadow.mapSize.set(size, size);
        s.shadow.map?.dispose();
        s.shadow.map = null;
      }
    }
    this.mirrorGlass.visible = high;
    this.mirrorStill.visible = !high;
    this.composer?.dispose();
    this.composer = null;
    if (high) {
      const c = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
      c.addPass(new RenderPass(this.scene, this.camera));
      c.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.07, 0.35, 1));
      c.addPass(new OutputPass());
      this.composer = c;
    }
    this.applyPixels();
    this.resize();
  }

  /** Spatial sound on or off. Call from a click handler: browsers only start audio after a gesture. */
  setSound(on: boolean) {
    if (on && !this.audio) {
      this.audio = new StoreAudio();
      this.audio.update(this.pose.x, this.pose.z, this.pose.yaw);
    } else if (!on && this.audio) {
      void this.audio.dispose();
      this.audio = null;
    }
  }

  /** Walk round every bay, pausing at each; any walking or looking by the shopper ends it. */
  startTour() {
    this.closeUpFov = null;
    this.tour = { stops: tourStops(), index: 0, dwell: 0 };
    this.walkTo(this.tour.stops[0].at);
    this.events.onTour?.(true);
  }

  stopTour() {
    if (!this.tour) return;
    this.tour = null;
    this.events.onTour?.(false);
  }

  /** A burst of sparkles over a display and a chime: feedback for picking a product. */
  celebrate(item: StoreItem) {
    this.audio?.chime();
    const group = this.pickables.find((g) => g.userData.item === item);
    if (!group || this.reducedMotion) return;
    const at = (group.userData.anchor as THREE.Vector3).clone();
    group.localToWorld(at);
    this.burst(at);
  }

  dispose() {
    this.disposed = true;
    this.roomEnv?.dispose();
    cancelAnimationFrame(this.raf);
    for (const c of this.cleanups) c();
    if (this.audio) void this.audio.dispose();
    this.composer?.dispose();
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

  private walkTo(where: Bay | "entrance") {
    const v = where === "entrance" ? ENTRANCE : viewpoint(where, this.camera.aspect < 1 ? VIEW_DISTANCE.narrow : VIEW_DISTANCE.wide);
    this.target = { x: v.x, z: v.z, yaw: v.yaw, pitch: where === "entrance" ? -0.06 : -0.1 };
    if (this.reducedMotion) Object.assign(this.pose, this.target);
  }

  // ---------------------------------------------------------------- room

  private track<T extends { dispose: () => void }>(d: T): T {
    this.disposables.add(d);
    return d;
  }

  private std(color: string, opts: THREE.MeshStandardMaterialParameters = {}) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...opts });
  }

  private glow(color: string) {
    const m = new THREE.MeshBasicMaterial({ color });
    this.glows.push(m);
    return m;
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

    const alive = () => !this.disposed;
    const anisotropy = this.maxAnisotropy;
    // Oiled oak under a satin lacquer: the clearcoat picks up the room's lights.
    const floorMat = new THREE.MeshPhysicalMaterial({ color: "#8A6A4A", roughness: 0.6, clearcoat: 0.35, clearcoatRoughness: 0.25 });
    const plaster = this.std("#D9CFC2", { roughness: 0.95 });
    const velvet = new THREE.MeshPhysicalMaterial({ color: "#6E2D3B", roughness: 0.9, sheen: 1, sheenColor: new THREE.Color("#C27A8A"), sheenRoughness: 0.4 });
    void Promise.all([
      scanned(this.textureLoader, floorMat, "floor", { repeat: [10, 10], relief: 0.8, anisotropy, alive }),
      scanned(this.textureLoader, plaster, "wall", { repeat: [8, 1.7], relief: 0.9, colour: false, anisotropy, alive }),
      scanned(this.textureLoader, velvet, "velvet", { repeat: [3, 1], relief: 0.7, colour: false, anisotropy, alive }),
    ]).then(() => { if (alive()) this.captureReflections(); });
    const timber = this.std("#7A5B40", { roughness: 0.55 });
    void scanned(this.textureLoader, timber, "floor", { repeat: [1, 0.3], relief: 0.3, anisotropy, alive });
    const cloth = this.std("#FFFFFF", { roughness: 0.95, vertexColors: true });
    this.fit = { metal: this.std("#8E8372", { metalness: 1, roughness: 0.32 }), wood: timber, light: this.glow("#FFE6BF"), cloth };
    const floor = this.add(new THREE.PlaneGeometry(W * 2, D * 2), floorMat, [0, 0, 0]);
    floor.rotation.x = -Math.PI / 2;

    const rug = this.add(new THREE.CircleGeometry(3.1, 64), new THREE.MeshPhysicalMaterial({ map: canvasTexture(1024, 1024, drawRug), roughness: 1, sheen: 0.6, sheenColor: new THREE.Color("#E9DCC8") }), [0, 0.006, 2.2]);
    rug.rotation.x = -Math.PI / 2;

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

    const ceiling = this.add(new THREE.PlaneGeometry(W * 2, D * 2), this.std("#5A5049", { roughness: 1 }), [0, H, 0]);
    ceiling.rotation.x = Math.PI / 2;
    // Recessed downlights: glowing discs in a grid.
    const downlight = this.glow("#FFE9C7");
    const disc = new THREE.CircleGeometry(0.13, 24);
    for (let x = -8; x <= 8; x += 4) for (let z = -8; z <= 8; z += 4) {
      if (Math.abs(x) <= 2 && z >= -2 && z <= 6) continue; // the skylight is here
      const d = this.add(disc, downlight, [x, H - 0.01, z]);
      d.rotation.x = Math.PI / 2;
    }

    // Pendant lamps over the centre.
    const shade = this.std("#C9A548", { ...BRASS, side: THREE.DoubleSide });
    const bulb = this.glow("#FFF1D6");
    for (const [x, z] of [[-1.4, 1.4], [0, 2.6], [1.4, 1.4]] as const) {
      this.add(new THREE.CylinderGeometry(0.006, 0.006, 1.4, 6), brass, [x, H - 0.7, z], { receive: false });
      this.add(new THREE.ConeGeometry(0.32, 0.3, 32, 1, true), shade, [x, H - 1.5, z], { receive: false });
      this.add(new THREE.SphereGeometry(0.09, 16, 12), bulb, [x, H - 1.6, z], { receive: false });
      const lamp = new THREE.PointLight("#FFD9A8", 9, 7, 2);
      lamp.position.set(x, H - 1.7, z);
      this.scene.add(lamp);
      this.pendants.push(lamp);
    }

    // Centre podium carrying the smart mirror, and planters by the door.
    this.add(new THREE.CylinderGeometry(1.0, 1.08, 0.42, 64), new THREE.MeshPhysicalMaterial({ color: "#CFC7BC", roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4 }), [0, 0.21, 2.2], { shadow: true });
    this.contactShadow(0, 0.008, 2.2, 2.9, 2.9);
    this.add(new THREE.TorusGeometry(1.04, 0.018, 8, 96), brass, [0, 0.42, 2.2]).rotation.x = Math.PI / 2;
    this.buildMirror(0.43, 2.2);
    const corners: [number, number][] = [[-8.9, -8.9], [8.9, -8.9], [0, -9.1]];
    for (const [x, z] of corners) this.contactShadow(x, 0.005, z, 1.5, 1.5);
    plants(this.scene, "plant-large", corners.map(([x, z], i) => ({ at: [x, 0, z], scale: 1.35, turn: i * 1.7 })), alive)
      .catch(() => { if (alive()) for (const [x, z] of corners) this.plant(x, 0, z, 1); });

    // Shade where the walls meet the floor and the ceiling, and in the corners: light doesn't reach into an edge.
    const falloff = this.track(shadeTexture());
    for (const w of walls) {
      const inward = new THREE.Vector3(Math.sin(w.rotY), 0, Math.cos(w.rotY));
      const lay = (m: THREE.Mesh, off: number, y: number, rot: THREE.Euler) => {
        m.position.set(w.at[0] + inward.x * off, y, w.at[2] + inward.z * off);
        m.rotation.copy(rot);
        this.scene.add(m);
      };
      lay(edgeShade(falloff, w.len, 1.1, 0.6), 0.07, 0.003, new THREE.Euler(-Math.PI / 2, 0, w.rotY + Math.PI, "XYZ"));
      lay(edgeShade(falloff, w.len, 0.9, 0.55), 0.01, H - 0.02, new THREE.Euler(0, w.rotY, Math.PI, "YXZ"));
      lay(edgeShade(falloff, w.len, 1.6, 0.6), 0, H - 0.012, new THREE.Euler(Math.PI / 2, 0, -w.rotY, "XYZ"));
      for (const end of [-1, 1]) {
        const m = edgeShade(falloff, H, 1.0, 0.45);
        m.position.set(w.at[0] + inward.x * 0.012 + Math.cos(w.rotY) * (w.len / 2) * end, H / 2, w.at[2] + inward.z * 0.012 - Math.sin(w.rotY) * (w.len / 2) * end);
        m.rotation.set(0, w.rotY, (end * Math.PI) / 2, "YXZ");
        this.scene.add(m);
      }
    }

    // Velvet ottomans in the shoe gallery and a bench in the kids' corner.
    this.add(cushion(0.42, 0.44), velvet, [1.0, 0.22, -5.6], { shadow: true });
    this.add(cushion(0.42, 0.44), velvet, [7.0, 0.22, -5.6], { shadow: true });
    this.add(new THREE.BoxGeometry(1.8, 0.4, 0.5), timber, [-4, 0.2, -4.6], { shadow: true });
    this.contactShadow(1.0, 0.004, -5.6, 1.25, 1.25);
    this.contactShadow(7.0, 0.004, -5.6, 1.25, 1.25);
    this.contactShadow(-4, 0.004, -4.6, 2.3, 0.95);

    return floor;
  }

  /**
   * The sky, which tells the time: a skylight over the centre, clerestory windows above the back bays, and tall
   * shopfront windows either side of the door. Each is a sky gradient (vertex colours, updated with the mood);
   * soft beams of sunlight fall from the clerestory.
   */
  private buildWindows() {
    const { halfWidth: W, halfDepth: D, height: H } = ROOM;
    const frame = this.std("#2A2420", { roughness: 0.5, metalness: 0.3 });
    const pane = (w: number, h: number) => {
      const geo = new THREE.PlaneGeometry(w, h, 1, 1);
      geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(4 * 3), 3));
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
      this.windows.push(mesh);
      return mesh;
    };

    // Skylight: a recessed well in the ceiling with mullions.
    const sky = pane(3.6, 7.6);
    sky.position.set(0, H - 0.006, 2);
    sky.rotation.x = Math.PI / 2;
    this.scene.add(sky);
    for (const x of [-1.8, 0, 1.8]) this.add(new THREE.BoxGeometry(0.06, 0.08, 7.6), frame, [x, H - 0.04, 2]);
    for (let z = -1.8; z <= 5.8; z += 1.9) this.add(new THREE.BoxGeometry(3.6, 0.08, 0.06), frame, [0, H - 0.04, z]);

    // Clerestory windows above the kids' and shoe bays (back wall) and along the side walls.
    const clerestory: { at: [number, number, number]; rotY: number; len: number }[] = [
      { at: [0, 3.82, -D + 0.02], rotY: 0, len: 18 },
      { at: [-W + 0.02, 3.82, 0], rotY: Math.PI / 2, len: 18 },
      { at: [W - 0.02, 3.82, 0], rotY: -Math.PI / 2, len: 18 },
    ];
    for (const c of clerestory) {
      const strip = pane(c.len, 0.56);
      strip.position.set(...c.at);
      strip.rotation.y = c.rotY;
      this.scene.add(strip);
      const inward = new THREE.Vector3(Math.sin(c.rotY), 0, Math.cos(c.rotY));
      const along = new THREE.Vector3(Math.cos(c.rotY), 0, -Math.sin(c.rotY));
      for (let i = -c.len / 2; i <= c.len / 2 + 0.01; i += 1.5) {
        const p = new THREE.Vector3(...c.at).addScaledVector(along, i).addScaledVector(inward, 0.02);
        this.add(new THREE.BoxGeometry(0.05, 0.6, 0.05), frame, [p.x, c.at[1], p.z], { rotY: c.rotY });
      }
    }
    // Shopfront windows either side of the door.
    for (const x of [-6.4, 6.4]) {
      const win = pane(5, 2.9);
      win.position.set(x, 1.95, D - 0.02);
      win.rotation.y = Math.PI;
      this.scene.add(win);
      this.add(new THREE.BoxGeometry(5.1, 0.08, 0.08), frame, [x, 3.42, D - 0.05]);
      this.add(new THREE.BoxGeometry(5.1, 0.08, 0.08), frame, [x, 0.5, D - 0.05]);
      for (const dx of [-2.5, -0.83, 0.83, 2.5]) this.add(new THREE.BoxGeometry(0.06, 2.95, 0.08), frame, [x + dx, 1.95, D - 0.05]);
    }

    // Sunbeams: tall, faint, additive slabs slanting down from the back clerestory.
    for (const x of [-6.5, -2.2, 2.2, 6.5]) {
      const mat = new THREE.MeshBasicMaterial({ map: (this.shadowSprite ??= this.track(spriteTexture())), color: "#FFE2B0", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      this.beams.push(mat);
      const beam = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 6), mat);
      beam.position.set(x, 2.2, -D + 1.9);
      beam.rotation.set(-0.62, 0, 0);
      this.scene.add(beam);
    }
  }

  /** The smart mirror: real glass in a slim dark frame, edged with light, facing the door. */
  private buildMirror(y: number, z: number) {
    const w = 1.0, h = 2.0;
    const g = this.mirror;
    g.position.set(0, y, z);
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material, at: [number, number, number], shadow = false) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(...at);
      m.castShadow = shadow;
      g.add(m);
      return m;
    };
    const metal = this.std("#1B1D20", { metalness: 0.9, roughness: 0.35 });
    const light = new THREE.MeshBasicMaterial({ color: "#7FE9FF" });
    put(new RoundedBoxGeometry(w + 0.12, h + 0.12, 0.05, 4, 0.02), metal, [0, h / 2 + 0.06, 0], true);
    put(new RoundedBoxGeometry(w + 0.3, 0.03, 0.42, 3, 0.012), metal, [0, 0.015, 0], true);
    for (const x of [-1, 1]) put(new THREE.BoxGeometry(0.012, h + 0.024, 0.008), light, [(x * (w + 0.012)) / 2, h / 2 + 0.06, 0.028]);
    for (const top of [0, 1]) put(new THREE.BoxGeometry(w, 0.012, 0.008), light, [0, 0.054 + top * (h + 0.012), 0.028]);
    // HD reflects the room live; the lighter render shows a polished surface with the captured room in it.
    const face = new THREE.PlaneGeometry(w, h);
    this.mirrorGlass = new Reflector(face, { textureWidth: 512, textureHeight: 1024, multisample: 2, color: "#A9B4B8" });
    this.mirrorGlass.position.set(0, h / 2 + 0.06, 0.027);
    this.mirrorStill = put(face, new THREE.MeshStandardMaterial({ color: "#C4CDD1", metalness: 1, roughness: 0.04 }), [0, h / 2 + 0.06, 0.027]);
    // The room behind the shopper hardly moves: refresh its reflection every fourth frame.
    const reflect = this.mirrorGlass.onBeforeRender.bind(this.mirrorGlass);
    this.mirrorGlass.onBeforeRender = (...args) => { if (this.frame % 4 === 0) reflect(...args); };
    g.add(this.mirrorGlass);
    this.track({ dispose: () => this.mirrorGlass.dispose() });
    const label = canvasTexture(1024, 512, drawMirrorLabel);
    put(new THREE.PlaneGeometry(0.98, 0.49), new THREE.MeshBasicMaterial({ map: label, transparent: true, depthWrite: false }), [0, 1.15, 0.03]);
    this.scanLine = put(new THREE.PlaneGeometry(w, 0.09), new THREE.MeshBasicMaterial({ map: canvasTexture(8, 64, drawBeam), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }), [0, 1, 0.031]);
    this.scene.add(g);
  }

  /** A potted palm: arching stems, each with pairs of folded, tapering leaflets. */
  private plant(x: number, y: number, z: number, scale: number) {
    const pot = new THREE.LatheGeometry([[0.001, 0], [0.19, 0], [0.2, 0.01], [0.26, 0.42], [0.275, 0.45], [0.265, 0.46], [0.245, 0.45], [0.24, 0.41], [0.001, 0.41]].map(([r, h]) => new THREE.Vector2(r * scale, h * scale)), 48);
    this.add(pot, this.std("#4A403A", { roughness: 0.6 }), [x, y, z], { shadow: true });
    if (y === 0) this.contactShadow(x, 0.004, z, 1.1 * scale, 1.1 * scale);
    const rnd = mulberry(Math.round((x + 11) * 100 + z));
    const pos: number[] = [], col: number[] = [];
    const light = new THREE.Color("#5E8A4E"), dark = new THREE.Color("#2C4F30"), shade = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const tri = (...pts: THREE.Vector3[]) => { for (const p of pts) { pos.push(p.x, p.y, p.z); col.push(shade.r, shade.g, shade.b); } };
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2 + rnd() * 0.4;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), across = new THREE.Vector3(-out.z, 0, out.x);
      const reach = (0.35 + rnd() * 0.35) * scale, rise = (0.75 + rnd() * 0.55) * scale;
      const stem = (t: number) => out.clone().multiplyScalar(0.05 * scale + reach * t * t).addScaledVector(up, 0.4 * scale + rise * (t - 0.32 * t * t * t));
      shade.copy(dark);
      for (let k = 0; k < 10; k++) { // the stem, a thin ribbon
        const p = stem(k / 10), q = stem((k + 1) / 10), w = across.clone().multiplyScalar(0.005 * scale);
        tri(p.clone().sub(w), p.clone().add(w), q.clone().add(w), p.clone().sub(w), q.clone().add(w), q.clone().sub(w));
      }
      for (let k = 0; k < 13; k++) {
        const t = 0.32 + (k / 13) * 0.68, root = stem(t);
        const along = stem(Math.min(1, t + 0.03)).sub(stem(t - 0.03)).normalize();
        const len = (0.3 * Math.sin(Math.PI * (0.18 + 0.72 * (k / 13))) + 0.05) * scale;
        for (const side of [-1, 1]) {
          const dir = across.clone().multiplyScalar(side).addScaledVector(along, 0.75).normalize();
          const at = (d: number, w: number, lift: number) => root.clone().addScaledVector(dir, len * d).addScaledVector(along, w).addScaledVector(up, lift - len * 0.45 * d * d);
          const w = 0.016 * scale;
          shade.copy(dark).lerp(light, 0.25 + rnd() * 0.75);
          tri(at(0, 0, 0), at(0.4, w, w * 0.6), at(0.4, 0, 0), at(0, 0, 0), at(0.4, 0, 0), at(0.4, -w, w * 0.6));
          tri(at(0.4, w, w * 0.6), at(1, 0, 0), at(0.4, 0, 0), at(0.4, 0, 0), at(1, 0, 0), at(0.4, -w, w * 0.6));
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    this.add(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), [x, y, z], { shadow: true });
  }

  /** The soft darkening where something meets the floor: what stops it looking like it floats. */
  private contactShadow(x: number, y: number, z: number, width: number, depth: number, parent: THREE.Object3D = this.scene) {
    this.shadowSprite ??= this.track(spriteTexture());
    const mat = new THREE.MeshBasicMaterial({ map: this.shadowSprite, color: "#120B07", transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
    m.position.set(x, y, z);
    m.rotation.x = -Math.PI / 2;
    m.raycast = () => {};
    parent.add(m);
  }

  /** Reflections of this room, not a generic one: brass, lacquer and polish pick up its own walls and lights. */
  private captureReflections() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const next = pmrem.fromScene(this.scene, 0.02, 0.1, 40, { position: new THREE.Vector3(0, 1.8, -1) });
    pmrem.dispose();
    this.scene.environment = next.texture;
    this.roomEnv?.dispose();
    this.roomEnv = next;
  }

  private buildLights() {
    this.hemi = new THREE.HemisphereLight("#FFF4E4", "#4A3528", 0.55);
    this.scene.add(this.hemi);
    // Daylight through the skylight and windows (no shadow: the spots cast those).
    this.sun = new THREE.DirectionalLight("#FFE8CC", 0.35);
    this.sun.position.set(2, 8, 4);
    this.scene.add(this.sun);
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
      // The track those beams come from.
      const along = new THREE.Vector3(-normal.z, 0, normal.x), y = ROOM.height - 0.02;
      const mid = new THREE.Vector3(centre.x + normal.x * 2.4, y, centre.z + normal.z * 2.4);
      const reach = bay === "Women" || bay === "Men" ? 3.2 : 2.6;
      const from = mid.clone().addScaledVector(along, -reach), to = mid.clone().addScaledVector(along, reach);
      lightTrack(this.scene, from, to, 5, (i) => from.clone().lerp(to, (i + 0.5) / 5).addScaledVector(new THREE.Vector3(normal.x, 0, normal.z), -2.4).setY(1.2), this.std("#1D1B1A", { metalness: 0.5, roughness: 0.5 }), this.glows[0]);
      this.spots.push(spot);
    }
  }

  /** Lights, sky and air for a moment of the day. */
  private applyMood(m: Mood) {
    this.hemi.color.set(m.hemiSky);
    this.hemi.groundColor.set(m.hemiGround);
    this.hemi.intensity = m.hemi;
    this.sun.color.set(m.sun);
    this.sun.intensity = m.sunIntensity * 0.6;
    this.scene.environmentIntensity = m.env;
    this.renderer.toneMappingExposure = m.exposure;
    (this.scene.background as THREE.Color).set(m.background);
    (this.scene.fog as THREE.Fog).color.set(m.background);
    for (const s of this.spots) { s.color.set(m.spot); s.intensity = m.spotIntensity; }
    for (const p of this.pendants) p.intensity = m.pendant;
    for (const g of this.glows) g.color.set(m.glow);
    const top = new THREE.Color(m.sky), bottom = new THREE.Color(m.horizon);
    for (const w of this.windows) {
      const c = w.geometry.getAttribute("color") as THREE.BufferAttribute;
      // PlaneGeometry vertex order: top-left, top-right, bottom-left, bottom-right.
      c.setXYZ(0, top.r, top.g, top.b); c.setXYZ(1, top.r, top.g, top.b);
      c.setXYZ(2, bottom.r, bottom.g, bottom.b); c.setXYZ(3, bottom.r, bottom.g, bottom.b);
      c.needsUpdate = true;
    }
    for (const b of this.beams) { b.color.set(m.sun); b.opacity = Math.max(0, m.sunIntensity - 0.3) * 0.06; }
    if (this.dust) (this.dust.material as THREE.PointsMaterial).opacity = 0.12 + m.sunIntensity * 0.15;
  }

  // ---------------------------------------------------------------- bays

  private buildBay(bay: Bay, items: StoreItem[]) {
    const { centre, normal } = BAY_LAYOUT[bay];
    const rotY = facing(bay);
    const back = new THREE.Vector3(centre.x, 0, centre.z).addScaledVector(new THREE.Vector3(normal.x, 0, normal.z), -1.25);
    const width = bay === "Women" || bay === "Men" ? 8.6 : 6.4;

    // A lit alcove in the bay's colour, with stock on the walls behind the displays and the bay's name in brass.
    const wall = this.std(BAY_STYLE[bay].wall, { roughness: 0.95 });
    void scanned(this.textureLoader, wall, "wall", { repeat: [4, 1.5], relief: 0.8, colour: false, anisotropy: this.maxAnisotropy, alive: () => !this.disposed });
    const set = new THREE.Group();
    set.position.set(back.x, 0, back.z);
    set.rotation.y = rotY;
    this.scene.add(set);
    this.add(new THREE.BoxGeometry(width, 3.4, 0.12), wall, [back.x, 1.7, back.z], { rotY });
    alcove(set, width, 3.4, 0.62, wall, this.fit);
    this.stock(bay, items, set, width);
    const cove = back.clone().addScaledVector(new THREE.Vector3(normal.x, 0, normal.z), 0.08);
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
      const group = buildDisplay(bay, i);
      if (item.imageUrl) {
        loadPhoto(this.textureLoader, item.imageUrl).then((map) => {
          if (this.disposed) map.dispose();
          else putOnDisplay(group, bay, map, { clock: this.clock, phase: i * 1.7 });
        }, () => { /* no photo: the bare display stands, as it does for a product without one */ });
      }
      const foot = group.userData.footprint as { y: number; width: number; depth: number };
      this.contactShadow(0, foot.y, 0, foot.width, foot.depth, group);
      const under = group.userData.shoeShadow as typeof foot | undefined;
      if (under) this.contactShadow(0, under.y, 0, under.width, under.depth, group);
      group.position.set(slots[i].x, 0, slots[i].z);
      group.rotation.y = rotY;
      group.userData.item = item;
      group.userData.phase = i * 1.3 + BAYS.indexOf(bay);
      this.scene.add(group);
      this.pickables.push(group);
    });
  }

  /** Fills a bay's walls with its products in their other colours: rails, folded knits, or a wall of shoes. */
  private stock(bay: Bay, items: StoreItem[], set: THREE.Group, width: number) {
    if (!items.length) return;
    const rnd = mulberry(BAYS.indexOf(bay) * 97 + 5);
    const urls = items.flatMap((item) => item.product.colours.map((c) => ({ item, url: imageForColour(item.product, c.name) })))
      .filter((v): v is { item: StoreItem; url: string } => !!v.url);
    const colours = items.flatMap((i) => i.product.colours.map((c) => c.hex));
    const photos = urls.map(({ item, url }) => ({ item, map: loadPhoto(this.textureLoader, apiAssetUrl(url)) }));
    for (const p of photos) p.map.catch(() => undefined);
    /** Puts variant n somewhere once its photo is in; clicking it opens the product, like the display itself. */
    const place = (n: number, put: (map: THREE.Texture) => THREE.Object3D | null) => {
      const { item, map } = photos[n % photos.length];
      map.then((t) => {
        if (this.disposed) return t.dispose();
        const o = put(t);
        if (!o) return;
        o.userData.item = item;
        o.userData.anchor = new THREE.Vector3(0, 0.1, 0);
        this.pickables.push(o);
      }, () => undefined);
    };

    if (bay === "Footwear") {
      const span = width - 0.7, per = 7;
      [1.28, 1.72, 2.16].forEach((y, row) => {
        shelf(set, 0, y, span, 0.3, this.fit);
        for (let i = 0; i < per; i++) {
          const x = (i - (per - 1) / 2) * (span / per);
          place(row * 4 + i, (map) => {
            const shoes = shelfShoes(map);
            if (!shoes) return null;
            const g = new THREE.Group();
            g.position.set(x, y + 0.021, 0.23);
            g.rotation.y = 0.12;
            g.add(shoes);
            set.add(g);
            return g;
          });
        }
      });
      return;
    }

    const small = bay === "Kids", hangY = small ? 1.5 : 2.02, shelfY = small ? 1.86 : 2.36;
    const shoulders = FIGURES[bay].shoulder, side = width / 2 - (small ? 0.72 : 0.95), length = small ? 1.1 : 1.5;
    let n = 0;
    for (const s of [-1, 1]) {
      rail(set, s * side, hangY, 0.34, length, this.fit);
      const count = small ? 4 : 5;
      for (let i = 0; i < count; i++) {
        const x = s * side + (i - (count - 1) / 2) * ((length - 0.42) / (count - 1)), yaw = s * -0.95 + (rnd() - 0.5) * 0.12;
        place(n++, (map) => {
          const garment = hangingGarment(map, bay);
          return garment && hang(set, garment, shoulders, [x, hangY - 0.012, 0.34], yaw, this.fit);
        });
      }
    }
    // Between the rails, a long shelf of folded pieces with a plant at each end.
    const run = (side - length / 2) * 2 - 0.3;
    shelf(set, 0, shelfY, run, 0.32, this.fit);
    const stacks = Math.floor(run / 0.42) - 1;
    const pieces: THREE.BufferGeometry[] = [];
    for (let i = 0; i < stacks; i++) {
      pieces.push(...foldedStack((i - (stacks - 1) / 2) * 0.42, shelfY + 0.02, 0.22, [colours[i % colours.length], colours[(i + 2) % colours.length]], 3 + Math.floor(rnd() * 4), rnd));
    }
    folded(set, pieces, this.fit.cloth);
    plants(set, "plant-small", [-1, 1].map((e) => ({ at: [e * (run / 2 - 0.13), shelfY + 0.02, 0.22] as [number, number, number], scale: 1.15, turn: e })), () => !this.disposed).catch(() => undefined);
  }

  // ---------------------------------------------------------------- air: dust and sparkles

  private buildDust() {
    const n = 160;
    const pos = new Float32Array(n * 3);
    const rnd = mulberry(42);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (rnd() * 2 - 1) * (ROOM.halfWidth - 0.5);
      pos[i * 3 + 1] = rnd() * (ROOM.height - 0.3) + 0.2;
      pos[i * 3 + 2] = (rnd() * 2 - 1) * (ROOM.halfDepth - 0.5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.sprite = this.track(spriteTexture());
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.02, map: this.sprite, transparent: true, opacity: 0.4, depthWrite: false,
      blending: THREE.AdditiveBlending, color: "#FFE9C8", sizeAttenuation: true,
    }));
    this.scene.add(this.dust);
  }

  private burst(at: THREE.Vector3) {
    this.clearSparkles();
    const n = 90;
    const pos = new Float32Array(n * 3);
    const velocity = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos.set([at.x, at.y - 0.3, at.z], i * 3);
      const a = Math.random() * Math.PI * 2, up = 0.6 + Math.random() * 1.4, out = 0.4 + Math.random() * 0.9;
      velocity.set([Math.cos(a) * out, up, Math.sin(a) * out], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.07, map: this.sprite, color: "#F3DA92", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.scene.add(points);
    this.sparkles = { points, velocity, age: 0 };
  }

  private clearSparkles() {
    if (!this.sparkles) return;
    this.scene.remove(this.sparkles.points);
    this.sparkles.points.geometry.dispose();
    (this.sparkles.points.material as THREE.Material).dispose();
    this.sparkles = null;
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
          this.stopTour();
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
      else if (this.overMirror()) this.events.onMirror();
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
      this.stopTour();
      this.closeUpFov = null;
      const p = clampToWalkable({ x: hit.point.x, z: hit.point.z });
      Object.assign(this.target, p);
    });

    const keyed = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    on(this.container, "keydown", (e) => {
      if (!keyed.includes(e.code)) return;
      e.preventDefault();
      this.stopTour();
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
      // Skip see-through parts of a product photo.
      if (!opaqueAt(hit)) continue;
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.item) o = o.parent;
      if (o) {
        this.hoveredObject = o;
        return o.userData.item as StoreItem;
      }
    }
    return null;
  }

  /** Whether the pointer (set by the last pick) is on the smart mirror. */
  private overMirror(): boolean {
    if (Math.abs(this.pointer.x) > 1 || Math.abs(this.pointer.y) > 1) return false;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObject(this.mirror, true).length > 0;
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
    this.camera.aspect = w / h;
    this.baseFov = w / h < 1 ? 72 : 58;
    this.camera.fov = this.closeUpFov ?? this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- frame loop

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    if (!this.visible || document.hidden) return;

    this.advanceTime(dt);
    this.advanceTour(dt);
    this.animate(dt, now);

    this.walk(dt);
    const k = this.reducedMotion ? 1 : 1 - Math.exp(-dt * (this.tour ? 1.6 : 3.2));
    this.pose.x += (this.target.x - this.pose.x) * k;
    this.pose.z += (this.target.z - this.pose.z) * k;
    this.pose.yaw += (this.target.yaw - this.pose.yaw) * k;
    this.pose.pitch += (this.target.pitch - this.pose.pitch) * k;
    const kd = 1 - Math.exp(-dt * 2.5);
    this.drift.yaw += (this.driftTarget.yaw - this.drift.yaw) * kd;
    this.drift.pitch += (this.driftTarget.pitch - this.drift.pitch) * kd;

    const bob = this.reducedMotion ? 0 : Math.min(Math.hypot(this.target.x - this.pose.x, this.target.z - this.pose.z), 1) * Math.sin(now / 160) * 0.015;
    const fov = this.closeUpFov ?? this.baseFov;
    if (Math.abs(this.camera.fov - fov) > 0.02) {
      this.camera.fov += (fov - this.camera.fov) * k;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(this.pose.x, EYE_HEIGHT + bob, this.pose.z);
    this.camera.rotation.set(this.pose.pitch + this.drift.pitch, this.pose.yaw + this.drift.yaw, 0, "YXZ");
    this.audio?.update(this.pose.x, this.pose.z, this.pose.yaw + this.drift.yaw);

    // Hover tests go through every garment's triangles: ten times a second is plenty. Between them the label follows.
    this.updateHover(now - this.lastHover > 100);
    if (now - this.lastHover > 100) this.lastHover = now;
    // Only the slow turntables move, so shadows are redrawn now and then, and at once while things are arriving.
    this.frame++;
    if (this.frame % (this.motion ? 8 : 40) === 0) this.renderer.shadowMap.needsUpdate = true;
    this.keepPace(dt * 1000);
    if (now - this.lastBayCheck > 250) {
      this.lastBayCheck = now;
      const bay = bayInView(this.pose, this.pose.yaw);
      if (bay !== this.bay) {
        this.bay = bay;
        this.events.onBay(bay);
      }
    }
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    if (!this.readyFired) {
      this.readyFired = true;
      this.events.onReady();
    }
  };

  /** The day: runs on its own in auto mode, else glides to the chosen time the short way round the dial. */
  private advanceTime(dt: number) {
    let settled = false;
    if (this.autoTime) this.dial = (this.dial + dt / DAY_SECONDS) % 1;
    else if (this.dialTarget !== null) {
      let d = this.dialTarget - this.dial;
      if (d > 0.5) d -= 1;
      if (d < -0.5) d += 1;
      if (Math.abs(d) < 0.0005) {
        this.dial = this.dialTarget;
        this.dialTarget = null;
        settled = true;
      } else this.dial = (this.dial + d * (1 - Math.exp(-dt * 1.4)) + 1) % 1;
    } else return;
    this.applyMood(moodAt(this.dial));
    if (settled) this.captureReflections();
    const named = timeAt(this.dial);
    if (named !== this.time) {
      this.time = named;
      this.events.onTime?.(named);
    }
  }

  private advanceTour(dt: number) {
    const tour = this.tour;
    if (!tour) return;
    const stop = tour.stops[tour.index];
    const arrived = Math.hypot(this.pose.x - this.target.x, this.pose.z - this.target.z) < 0.2 && Math.abs(this.pose.yaw - this.target.yaw) < 0.06;
    if (!arrived) return;
    tour.dwell += dt;
    if (tour.dwell < stop.dwell) return;
    if (tour.index === tour.stops.length - 1) return this.stopTour();
    tour.index++;
    tour.dwell = 0;
    this.walkTo(tour.stops[tour.index].at);
  }

  /** Turntables, fabric, dust and sparkles. Motion off eases the turntables back to face front. */
  private animate(dt: number, now: number) {
    const moving = this.motion && !this.reducedMotion;
    this.turn += ((moving ? 1 : 0) - this.turn) * (1 - Math.exp(-dt * 2));
    if (moving) this.clock.value += dt;
    const t = now / 1000;
    for (const g of this.pickables) {
      const table = g.userData.turntable as THREE.Object3D | undefined;
      if (table) table.rotation.y = Math.sin(t * 0.35 + (g.userData.phase as number)) * 0.42 * this.turn;
    }
    if (moving) this.scanLine.position.y = 1.06 + Math.sin(t * 0.9) * 0.94;
    if (moving) {
      const pos = this.dust.geometry.getAttribute("position") as THREE.BufferAttribute;
      const a = pos.array as Float32Array;
      for (let i = 0; i < a.length; i += 3) {
        a[i] += Math.sin(t * 0.3 + i) * 0.0009;
        a[i + 1] += 0.0012 + Math.sin(t * 0.5 + i * 0.7) * 0.0006;
        a[i + 2] += Math.cos(t * 0.27 + i) * 0.0009;
        if (a[i + 1] > ROOM.height - 0.1) a[i + 1] = 0.2;
      }
      pos.needsUpdate = true;
    }
    const sp = this.sparkles;
    if (sp) {
      sp.age += dt;
      const pos = sp.points.geometry.getAttribute("position") as THREE.BufferAttribute;
      const a = pos.array as Float32Array;
      for (let i = 0; i < a.length; i += 3) {
        sp.velocity[i + 1] -= 2.2 * dt;
        a[i] += sp.velocity[i] * dt;
        a[i + 1] += sp.velocity[i + 1] * dt;
        a[i + 2] += sp.velocity[i + 2] * dt;
      }
      pos.needsUpdate = true;
      (sp.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - sp.age / 1.4);
      if (sp.age > 1.4) this.clearSparkles();
    }
  }

  private walk(dt: number) {
    if (!this.keys.size) return;
    this.closeUpFov = null;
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

  /** Draws fewer pixels when frames are slow and more when there is time to spare, so walking stays smooth. */
  private keepPace(ms: number) {
    this.pace += (ms - this.pace) * 0.05;
    if (this.frame % 45 !== 0) return;
    const next = this.pace > 30 ? Math.max(0.7, this.pixels - 0.1) : this.pace < 18.5 ? Math.min(1, this.pixels + 0.05) : this.pixels;
    if (next === this.pixels) return;
    this.pixels = next;
    this.applyPixels();
  }

  private applyPixels() {
    const ratio = Math.min(window.devicePixelRatio || 1, this.composer ? 2 : 1.5) * this.pixels;
    this.renderer.setPixelRatio(ratio);
    this.composer?.setPixelRatio(ratio);
  }

  private updateHover(test: boolean) {
    const item = this.drag?.moved ? null : test ? this.pick() : this.hovered;
    if (test) this.renderer.domElement.style.cursor = item || (!this.drag?.moved && this.overMirror()) ? "pointer" : "";
    if (item !== this.hovered) {
      this.hovered = item;
      this.events.onHover(item);
    }
    const tag = this.hud.tag;
    if (!item) return;
    const group = this.hoveredObject;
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
  if (!mat?.alphaTest || !mat.map?.image || !hit.uv) return true;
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

/** The words that float on the smart mirror's glass. */
function drawMirrorLabel(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.textAlign = "center";
  ctx.shadowColor = "rgba(70, 215, 255, 0.9)";
  ctx.shadowBlur = 22;
  ctx.fillStyle = "#E9FCFF";
  ctx.font = '600 104px "DM Sans", system-ui, sans-serif';
  ctx.fillText("Smart mirror", w / 2, h * 0.45);
  ctx.font = '500 58px "DM Sans", system-ui, sans-serif';
  ctx.fillStyle = "#A8F0FF";
  ctx.fillText("Tap to see what suits you", w / 2, h * 0.68);
}

/** A horizontal bar of light, soft above and below. */
function drawBeam(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "rgba(80, 220, 255, 0)");
  g.addColorStop(0.5, "rgba(190, 247, 255, 1)");
  g.addColorStop(1, "rgba(80, 220, 255, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** A round upholstered seat with a soft top edge. */
function cushion(r: number, h: number): THREE.LatheGeometry {
  const pts: [number, number][] = [[0.001, -h / 2], [r * 0.97, -h / 2], [r, -h / 2 + 0.03], [r, h / 2 - 0.09], [r * 0.985, h / 2 - 0.035], [r * 0.93, h / 2 - 0.006], [r * 0.8, h / 2 + 0.008], [0.001, h / 2 + 0.016]];
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 64);
}

/** A soft round dot, for dust and sparkles. */
function spriteTexture(): THREE.CanvasTexture {
  return canvasTexture(64, 64, (ctx, w) => {
    const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.5)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, w);
  });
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
