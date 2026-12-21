// Puts the camera try-on's runtime where the site serves it (public/mediapipe), so try-on loads nothing
// from third-party CDNs at run time. The WebAssembly comes from the installed @mediapipe/tasks-vision
// package; the pose model (~5.5 MB) and the selfie segmenter (~250 KB, cuts the shopper out of a photo's
// background for the Look Show) are downloaded once from Google's MediaPipe model store.
// Runs before `next dev` and `next build`; the files are not committed (see .gitignore).
import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, "public", "mediapipe");
const wasmSrc = path.join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const MODELS = {
  "pose_landmarker_lite.task": "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
  "selfie_segmenter.tflite": "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite",
};

const exists = (p) => stat(p).then((s) => s.size > 0, () => false);

await mkdir(path.join(out, "wasm"), { recursive: true });
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  await copyFile(path.join(wasmSrc, f), path.join(out, "wasm", f));
}
for (const [name, url] of Object.entries(MODELS)) {
  const file = path.join(out, name);
  if (await exists(file)) continue;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await writeFile(file, Buffer.from(await res.arrayBuffer()));
    console.log(`try-on: downloaded ${name}`);
  } catch (err) {
    // Not fatal: the store works without it, and try-on explains what is unavailable.
    console.warn(`try-on: could not download ${name} (${err.message}); put it in ${file} to enable it`);
  }
}
