// Reading a person out of a still photo, shared by the try-on's Look Show and the smart mirror.
// Everything happens in the browser; the photo isn't uploaded.
import type { ImageSegmenter } from "@mediapipe/tasks-vision";
import type { Head, Pt } from "@/lib/store";
import { cutOut, samplePatch, type Person } from "./lookShow";
import { LM, personMask, point, type Landmark } from "./vision";

export function loadImage(src: string, cors = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That image couldn't be read."));
    img.src = src;
  });
}

/** A still image as a canvas at most 1280 px on its long side (pose and segmentation both read it). */
export function toCanvas(src: CanvasImageSource, width: number, height: number, mirror = false): HTMLCanvasElement {
  const scale = Math.min(1, 1280 / Math.max(width, height));
  const c = document.createElement("canvas");
  c.width = Math.round(width * scale);
  c.height = Math.round(height * scale);
  const ctx = c.getContext("2d")!;
  if (mirror) {
    ctx.translate(c.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** The person cut out of the photo, with their skin tone read from both cheeks. `mask` is null without a segmenter. */
export function readPerson(still: HTMLCanvasElement, marks: Landmark[], head: Head, segmenter: ImageSegmenter | null): { person: Person; mask: Float32Array | null } {
  const W = still.width, H = still.height, e = head.earSpan;
  const mask = segmenter ? personMask(segmenter, still, point(marks, LM.NOSE, W, H)) : null;
  const { canvas: cutout, top } = cutOut(still, W, H, mask);
  // Below each eye, towards the mouth corner.
  const cheeks = [point(marks, LM.L_EYE, W, H), point(marks, LM.R_EYE, W, H)].filter((p): p is Pt => !!p)
    .map((p) => samplePatch(still, W, H, p.x + (head.cx - p.x) * 0.15, p.y + 0.42 * e, Math.max(2, e * 0.06)));
  const skin = cheeks[0] ?? "rgb(198, 150, 120)";
  return { person: { cutout, width: W, height: H, head, top: top || Math.max(0, head.eyeY - 1.2 * e), skin }, mask };
}
