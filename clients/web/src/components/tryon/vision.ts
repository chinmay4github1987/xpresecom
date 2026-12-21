// MediaPipe in the browser, served from our own /mediapipe path (see scripts/tryon-assets.mjs).
// Pose finds the body; the selfie segmenter separates the person from the background.
import type { ImageSegmenter, PoseLandmarker } from "@mediapipe/tasks-vision";
import { headFrom, type Head, type Pt } from "@/lib/store";

const WASM = "/mediapipe/wasm";
const POSE_MODEL = "/mediapipe/pose_landmarker_lite.task";
const SEGMENT_MODEL = "/mediapipe/selfie_segmenter.tflite";

export type Landmark = { x: number; y: number; visibility?: number };

// BlazePose landmark indices.
export const LM = { NOSE: 0, L_EYE: 2, R_EYE: 5, L_EAR: 7, R_EAR: 8, MOUTH_L: 9, MOUTH_R: 10, L_SHOULDER: 11, R_SHOULDER: 12, L_ANKLE: 27, R_ANKLE: 28, L_HEEL: 29, R_HEEL: 30 };

type Vision = typeof import("@mediapipe/tasks-vision");
let vision: Promise<{ lib: Vision; fileset: Awaited<ReturnType<Vision["FilesetResolver"]["forVisionTasks"]>> }> | null = null;

function load() {
  vision ??= (async () => {
    const lib = await import("@mediapipe/tasks-vision");
    return { lib, fileset: await lib.FilesetResolver.forVisionTasks(WASM) };
  })();
  vision.catch(() => { vision = null; });
  return vision;
}

async function withGpuFallback<T>(make: (delegate: "GPU" | "CPU") => Promise<T>): Promise<T> {
  try {
    return await make("GPU");
  } catch {
    return make("CPU");
  }
}

export async function createPose(): Promise<PoseLandmarker> {
  const model = await fetch(POSE_MODEL, { method: "HEAD" });
  if (!model.ok) throw new Error("Try-on isn't set up on this server yet (the pose model is missing).");
  const { lib, fileset } = await load();
  return withGpuFallback((delegate) => lib.PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: POSE_MODEL, delegate },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5,
  }));
}

/** Null when the segmenter model isn't installed: the Look Show then uses the photo as it is. */
export async function createSegmenter(): Promise<ImageSegmenter | null> {
  const model = await fetch(SEGMENT_MODEL, { method: "HEAD" }).catch(() => null);
  if (!model?.ok) return null;
  const { lib, fileset } = await load();
  return withGpuFallback((delegate) => lib.ImageSegmenter.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: SEGMENT_MODEL, delegate },
    runningMode: "IMAGE",
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  }));
}

/** Person confidence per pixel (row-major, the image's size), oriented so the face scores high. */
export function personMask(seg: ImageSegmenter, img: HTMLCanvasElement | HTMLImageElement, nose: Pt | null): Float32Array | null {
  let out: Float32Array | null = null;
  seg.segment(img, (result) => {
    const masks = result.confidenceMasks ?? [];
    const mask = masks[masks.length - 1]; // the last category is the person
    if (mask) out = mask.getAsFloat32Array().slice();
  });
  const mask = out as Float32Array | null;
  if (mask && nose) {
    const w = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
    const i = Math.round(nose.y) * w + Math.round(nose.x);
    if (mask[i] !== undefined && mask[i] < 0.5) for (let k = 0; k < mask.length; k++) mask[k] = 1 - mask[k];
  }
  return mask;
}

/** Landmark i in pixels, or null when it isn't confidently visible. `mirror` flips x for a mirrored picture. */
export function point(marks: Landmark[] | undefined, i: number, width: number, height: number, mirror = false, minVisibility = 0.5): Pt | null {
  const m = marks?.[i];
  if (!m || (m.visibility ?? 1) < minVisibility) return null;
  return { x: (mirror ? 1 - m.x : m.x) * width, y: m.y * height };
}

export function headOf(marks: Landmark[] | undefined, width: number, height: number, mirror = false): Head | null {
  const p = (i: number) => point(marks, i, width, height, mirror);
  const le = p(LM.L_EYE), re = p(LM.R_EYE);
  if (!le || !re) return null;
  const ml = p(LM.MOUTH_L), mr = p(LM.MOUTH_R);
  return headFrom([le, re], [p(LM.L_EAR), p(LM.R_EAR)], ml && mr ? [ml, mr] : null);
}
