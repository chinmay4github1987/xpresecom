// "View in your room": the product's store display placed on your floor at real size.
// Android (Chrome, ARCore): a WebXR immersive-ar session with hit testing; tap to place, tap again to move.
// iPhone and iPad (Safari): the display exported as USDZ and opened in AR Quick Look.
import * as THREE from "three";
import { USDZExporter } from "three/examples/jsm/exporters/USDZExporter.js";
import type { Bay } from "@/lib/store";
import { buildDisplay, loadPhoto, putOnDisplay } from "./displays";

export type ArKind = "webxr" | "quicklook" | null;

/** Which kind of AR this browser offers, if any. */
export async function arSupport(): Promise<ArKind> {
  if (typeof window === "undefined") return null;
  const xr = (navigator as Navigator & { xr?: { isSessionSupported(mode: string): Promise<boolean> } }).xr;
  try {
    if (xr && (await xr.isSessionSupported("immersive-ar"))) return "webxr";
  } catch { /* not allowed here: fall through */ }
  const a = document.createElement("a");
  return a.relList?.supports?.("ar") ? "quicklook" : null;
}

export type ArItem = { bay: Bay; imageUrl?: string; label: string };

/** Opens AR Quick Look on the display, exported as USDZ. */
export async function openQuickLook(item: ArItem): Promise<void> {
  const group = await displayFor(item);
  const usdz = await new USDZExporter().parseAsync(group, { quickLookCompatible: true });
  const url = URL.createObjectURL(new Blob([usdz as BlobPart], { type: "model/vnd.usdz+zip" }));
  const a = document.createElement("a");
  a.rel = "ar";
  a.href = url;
  a.appendChild(document.createElement("img")); // Quick Look only opens links that wrap an image
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Starts a WebXR AR session. `overlay` is shown over the camera view (instructions and an Exit button) and must
 * already be in the document. Resolves when the session has started; `onEnd` runs when it finishes.
 */
export async function startWebXr(item: ArItem, overlay: HTMLElement, onEnd: () => void, onPlaced: () => void): Promise<void> {
  const xr = (navigator as Navigator & { xr: XRSystem }).xr;
  const session = await xr.requestSession("immersive-ar", {
    requiredFeatures: ["hit-test"],
    optionalFeatures: ["dom-overlay", "light-estimation"],
    domOverlay: { root: overlay },
  } as XRSessionInit);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local");

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#8a7a6a", 1.4));
  const sun = new THREE.DirectionalLight("#ffffff", 1.6);
  sun.position.set(1.5, 3, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun, sun.target);

  const display = await displayFor(item);
  display.visible = false;
  // A soft contact shadow on the real floor.
  const catcher = new THREE.Mesh(new THREE.CircleGeometry(0.7, 48), new THREE.ShadowMaterial({ opacity: 0.35 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.receiveShadow = true;
  display.add(catcher);
  scene.add(display);

  const reticle = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.15, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#E9C97A" }));
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  await renderer.xr.setSession(session as unknown as XRSession);
  const viewer = await session.requestReferenceSpace("viewer");
  const hitSource = await session.requestHitTestSource?.({ space: viewer });
  if (!hitSource) {
    await session.end();
    renderer.dispose();
    throw new Error("This device can't find surfaces for AR");
  }

  session.addEventListener("select", () => {
    if (!reticle.visible) return;
    display.position.setFromMatrixPosition(reticle.matrix);
    // Face the shopper.
    const cam = renderer.xr.getCamera();
    display.rotation.y = Math.atan2(cam.position.x - display.position.x, cam.position.z - display.position.z);
    display.visible = true;
    sun.target.position.copy(display.position);
    navigator.vibrate?.(20);
    onPlaced();
  });

  renderer.setAnimationLoop((_t, frame) => {
    if (frame) {
      const space = renderer.xr.getReferenceSpace();
      const hit = space ? frame.getHitTestResults(hitSource)[0] : undefined;
      const pose = hit && space ? hit.getPose(space) : undefined;
      reticle.visible = !!pose;
      if (pose) reticle.matrix.fromArray(pose.transform.matrix);
    }
    renderer.render(scene, renderer.xr.getCamera());
  });

  session.addEventListener("end", () => {
    renderer.setAnimationLoop(null);
    hitSource.cancel();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    renderer.dispose();
    onEnd();
  });
}

async function displayFor(item: ArItem): Promise<THREE.Group> {
  const group = buildDisplay(item.bay);
  if (item.imageUrl) putOnDisplay(group, item.bay, await loadPhoto(new THREE.TextureLoader(), item.imageUrl));
  group.name = item.label;
  return group;
}
