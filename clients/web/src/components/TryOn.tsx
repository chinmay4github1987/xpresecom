"use client";

// Try-on. Live: the front camera with the product drawn over the shopper, following them (MediaPipe pose,
// in the browser). Look Show: from an uploaded photo, or a frame captured from the camera, a full-length
// look on a lit stage, even from a passport-size close-up. Nothing is uploaded: video, photos and
// snapshots stay on this device.
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ImageSegmenter, PoseLandmarker } from "@mediapipe/tasks-vision";
import { apiAssetUrl } from "@/lib/api/client";
import { formatInr, type Product } from "@/lib/catalog";
import { apparelPlacement, bayOf, chooseShoulders, footwearPlacement, imageForColour, type Placement, type Pt } from "@/lib/store";
import { Icon } from "./Icon";
import { cutOut, drawLookShow, samplePatch, type Person } from "./tryon/lookShow";
import { LM, createPose, createSegmenter, headOf, personMask, point, type Landmark } from "./tryon/vision";

type Phase = "intro" | "loading" | "live" | "show" | "photo" | "error";
type Frame = { source: CanvasImageSource; width: number; height: number; marks?: Landmark[]; mirror: boolean };

const HINT_APPAREL = "Face the camera so your face and shoulders are in view.";
const HINT_FOOTWEAR = "Point the camera at your feet, or step back so they're in view.";
const SHOW_STEP_MS = 2600;

/** Where the product goes on a body, from its landmarks; null when the body isn't found. */
function place(marks: Landmark[] | undefined, width: number, height: number, mirror: boolean, footwear: boolean): Placement | null {
  const p = (i: number) => point(marks, i, width, height, mirror);
  if (footwear) {
    const la = p(LM.L_ANKLE), ra = p(LM.R_ANKLE);
    return la && ra ? footwearPlacement(la, ra, p(LM.L_HEEL) ?? la, p(LM.R_HEEL) ?? ra) : null;
  }
  // Shoulders may sit at the edge of a close-up; accept low-visibility ones and let the head check them.
  const ls = point(marks, LM.L_SHOULDER, width, height, mirror, 0.3), rs = point(marks, LM.R_SHOULDER, width, height, mirror, 0.3);
  const shoulders = chooseShoulders(ls && rs ? [ls, rs] : null, headOf(marks, width, height, mirror));
  return shoulders ? apparelPlacement(shoulders[0], shoulders[1]) : null;
}

/** One camera frame (or a still photo) with the product over the body; returns a hint, "" when placed. */
function drawFrame(canvas: HTMLCanvasElement, f: Frame, garment: HTMLImageElement | null, footwear: boolean): string {
  if (canvas.width !== f.width || canvas.height !== f.height) {
    canvas.width = f.width;
    canvas.height = f.height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.save();
  if (f.mirror) {
    ctx.translate(f.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(f.source, 0, 0, f.width, f.height);
  ctx.restore();
  const at = place(f.marks, f.width, f.height, f.mirror, footwear);
  if (!at) return footwear ? HINT_FOOTWEAR : HINT_APPAREL;
  if (garment) {
    ctx.save();
    ctx.translate(at.cx, at.cy);
    ctx.rotate(at.angle);
    ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
    ctx.shadowBlur = 12;
    ctx.drawImage(garment, -at.w / 2, -at.anchorY, at.w, at.h);
    ctx.restore();
  }
  return "";
}

/** Eases landmarks towards the new detection so the overlay doesn't jitter. */
function smooth(prev: Landmark[] | null, next: Landmark[] | undefined): Landmark[] | null {
  if (!next) return null;
  if (!prev || prev.length !== next.length) return next;
  return next.map((m, i) => ({ x: prev[i].x + (m.x - prev[i].x) * 0.45, y: prev[i].y + (m.y - prev[i].y) * 0.45, visibility: m.visibility }));
}

function loadImage(src: string, cors = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("That image couldn't be read."));
    img.src = src;
  });
}

/** A still image as a canvas at most 1280 px on its long side (pose and segmentation both read it). */
function toCanvas(src: CanvasImageSource, width: number, height: number, mirror = false): HTMLCanvasElement {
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

type Look = { person: Person; place: Placement };

export function TryOn({ product, initialColour, onClose }: { product: Product; initialColour?: string; onClose: () => void }) {
  const footwear = bayOf(product) === "Footwear";
  const [phase, setPhase] = useState<Phase>("intro");
  const [error, setError] = useState("");
  const [hint, setHint] = useState("");
  const [colour, setColour] = useState(initialColour ?? product.colours[0]?.name);
  const [playing, setPlaying] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const poseRef = useRef<PoseLandmarker | null>(null);
  const segRef = useRef<ImageSegmenter | null | undefined>(undefined);
  const garmentRef = useRef<HTMLImageElement | null>(null);
  const lookRef = useRef<Look | null>(null);
  const photoRef = useRef<Frame | null>(null);
  const rafRef = useRef(0);
  const hintRef = useRef("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const showHint = useCallback((text: string) => {
    if (text === hintRef.current) return;
    hintRef.current = text;
    setHint(text);
  }, []);

  /** Redraws whatever is on screen with the current garment image. */
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (lookRef.current) {
      const c = product.colours.find((x) => x.name === colour);
      drawLookShow(canvas, lookRef.current.person, lookRef.current.place, garmentRef.current,
        { brand: product.brand, name: product.name, colour: c?.name, price: formatInr(product.price) });
      stageRef.current?.classList.remove("lookshow--flash");
      void stageRef.current?.offsetWidth; // restart the light sweep
      stageRef.current?.classList.add("lookshow--flash");
    } else if (photoRef.current) {
      showHint(drawFrame(canvas, photoRef.current, garmentRef.current, footwear));
    }
  }, [product, colour, footwear, showHint]);

  // The product image in the chosen colour, loaded with CORS so snapshots can be saved.
  useEffect(() => {
    const url = imageForColour(product, colour);
    if (!url) return;
    let live = true;
    loadImage(apiAssetUrl(url), true).then((img) => {
      if (!live) return;
      garmentRef.current = img;
      redraw();
    }).catch(() => {});
    return () => { live = false; };
  }, [product, colour, redraw]);

  // "Play the show": step through every colour.
  useEffect(() => {
    if (!playing || product.colours.length < 2) return;
    const id = setInterval(() => {
      setColour((current) => {
        const i = product.colours.findIndex((c) => c.name === current);
        return product.colours[(i + 1) % product.colours.length].name;
      });
    }, SHOW_STEP_MS);
    return () => clearInterval(id);
  }, [playing, product.colours]);

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    videoRef.current = null;
  }, []);

  useEffect(() => () => {
    stopCamera();
    poseRef.current?.close();
    segRef.current?.close();
  }, [stopCamera]);

  // Escape closes; focus starts inside the dialog.
  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function pose(): Promise<PoseLandmarker> {
    poseRef.current ??= await createPose();
    return poseRef.current;
  }

  function fail(err: unknown) {
    stopCamera();
    const name = (err as DOMException)?.name;
    setError(name === "NotAllowedError" ? "Camera permission was declined. Allow the camera for this site, or upload a photo instead."
      : name === "NotFoundError" ? "No camera was found. You can upload a photo instead."
      : (err as Error)?.message || "Try-on couldn't start.");
    setPlaying(false);
    setPhase("error");
  }

  async function startCamera() {
    lookRef.current = null;
    photoRef.current = null;
    setPlaying(false);
    setPhase("loading");
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't open a camera here. Try uploading a photo instead.");
      const [lm, stream] = await Promise.all([
        pose(),
        navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }),
      ]);
      streamRef.current = stream;
      const video = document.createElement("video");
      videoRef.current = video;
      video.muted = true;
      video.playsInline = true;
      video.srcObject = stream;
      await video.play();
      setPhase("live");
      let lastTime = -1;
      let marks: Landmark[] | null = null;
      const tick = () => {
        rafRef.current = requestAnimationFrame(tick);
        if (!canvasRef.current || video.readyState < 2 || video.currentTime === lastTime) return;
        lastTime = video.currentTime;
        marks = smooth(marks, lm.detectForVideo(video, performance.now()).landmarks[0]);
        showHint(drawFrame(canvasRef.current, { source: video, width: video.videoWidth, height: video.videoHeight, marks: marks ?? undefined, mirror: true }, garmentRef.current, footwear));
      };
      tick();
    } catch (err) {
      fail(err);
    }
  }

  /** Builds the look from a still: finds the person, cuts them out, and puts the garment on them. */
  async function lookFrom(still: HTMLCanvasElement) {
    stopCamera();
    setPhase("loading");
    setError("");
    const lm = await pose();
    const marks = lm.detectForVideo(still, performance.now()).landmarks[0];
    const W = still.width, H = still.height;
    const head = headOf(marks, W, H);
    const at = place(marks, W, H, false, footwear);

    if (footwear || !head || !at) {
      // Shoes need feet in the picture; without a face there is no look to build. Show the photo with a hint.
      lookRef.current = null;
      photoRef.current = { source: still, width: W, height: H, marks, mirror: false };
      setPhase("photo");
      requestAnimationFrame(redraw);
      return;
    }

    if (segRef.current === undefined) segRef.current = await createSegmenter().catch(() => null);
    const nose = point(marks, LM.NOSE, W, H);
    const mask = segRef.current ? personMask(segRef.current, still, nose) : null;
    const { canvas: cutout, top } = cutOut(still, W, H, mask);
    // Skin tone from both cheeks: below each eye, towards the mouth corner.
    const e = head.earSpan;
    const cheeks = [point(marks, LM.L_EYE, W, H), point(marks, LM.R_EYE, W, H)].filter((p): p is Pt => !!p)
      .map((p) => samplePatch(still, W, H, p.x + (head.cx - p.x) * 0.15, p.y + 0.42 * e, Math.max(2, e * 0.06)));
    const skin = cheeks[0] ?? "rgb(198, 150, 120)";
    lookRef.current = { person: { cutout, width: W, height: H, head, top: top || Math.max(0, head.eyeY - 1.2 * e), skin }, place: at };
    photoRef.current = null;
    setPhase("show");
    requestAnimationFrame(redraw);
  }

  async function tryPhoto(file: File) {
    try {
      const url = URL.createObjectURL(file);
      const img = await loadImage(url);
      URL.revokeObjectURL(url);
      await lookFrom(toCanvas(img, img.naturalWidth, img.naturalHeight));
    } catch (err) {
      fail(err);
    }
  }

  async function captureLook() {
    const video = videoRef.current;
    if (!video) return;
    // The camera shows a mirror image; keep the capture the way the shopper saw it.
    const still = toCanvas(video, video.videoWidth, video.videoHeight, true);
    try {
      await lookFrom(still);
    } catch (err) {
      fail(err);
    }
  }

  function snapshot() {
    canvasRef.current?.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `xpresecom-look-${product.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}${colour ? `-${colour.toLowerCase()}` : ""}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, "image/png");
  }

  /** Tilts the stage towards the cursor and moves the sheen with it. */
  function tilt(e: React.PointerEvent<HTMLDivElement>) {
    const el = stageRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--ry", `${(x - 0.5) * 10}deg`);
    el.style.setProperty("--rx", `${(0.5 - y) * 8}deg`);
    el.style.setProperty("--lx", `${x * 100}%`);
    el.style.setProperty("--ly", `${y * 100}%`);
  }
  function untilt() {
    const el = stageRef.current;
    if (!el) return;
    for (const v of ["--rx", "--ry"]) el.style.setProperty(v, "0deg");
  }

  const showCanvas = phase === "live" || phase === "show" || phase === "photo";
  const isShow = phase === "show";
  // A portal, so the dialog sits above the page and no surrounding styles (a gallery's, a card's) reach it.
  return createPortal(
    <div className="tryon__backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="tryon" role="dialog" aria-modal="true" aria-labelledby="tryon-title" tabIndex={-1} ref={dialogRef}>
        <header className="tryon__head">
          <div>
            <span className="overline">{isShow ? "Look Show" : "Virtual try-on"}</span>
            <h2 id="tryon-title" className="h3">{product.brand} · {product.name}</h2>
            <span className="muted">{formatInr(product.price)}</span>
          </div>
          <button type="button" className="icon-btn" aria-label="Close try-on" onClick={onClose}><Icon name="close" size={22} /></button>
        </header>

        <div className={`tryon__stage${isShow ? " tryon__stage--show" : ""}`} data-phase={phase}>
          <div ref={stageRef} className={isShow ? "lookshow lookshow--flash" : "tryon__frame"} onPointerMove={isShow ? tilt : undefined} onPointerLeave={isShow ? untilt : undefined}>
            <canvas ref={canvasRef} className="tryon__canvas" hidden={!showCanvas}
              aria-label={isShow ? `Full-length look: you wearing the ${product.name} in ${colour}` : `You wearing the ${product.name}`} />
          </div>
          {phase === "intro" || phase === "error" ? (
            <div className="tryon__intro">
              <Icon name="camera" size={40} color="var(--accent-ai)" />
              <p>
                {footwear
                  ? "Point your camera at your feet, or upload a photo that shows them."
                  : "Use your camera, or upload any photo of yourself: even a passport-size one. We'll build the full-length look."}
              </p>
              <p className="muted" style={{ fontSize: 13 }}>
                Your pictures stay on this device: they aren&apos;t uploaded or stored. The look is a guide to colour
                and proportion, not an exact fit.
              </p>
              {error ? <p className="alert alert--error" role="alert">{error}</p> : null}
              <div className="tryon__actions">
                <button type="button" className="btn btn--ai" onClick={() => void startCamera()}><Icon name="camera" size={18} /> Start camera</button>
                <button type="button" className="btn btn--secondary" onClick={() => fileRef.current?.click()}>Upload a photo</button>
              </div>
            </div>
          ) : null}
          {phase === "loading" ? <div className="tryon__intro" role="status">Building your look…</div> : null}
          {(phase === "live" || phase === "photo") && hint ? <div className="tryon__hint" role="status">{hint}</div> : null}
          <input ref={fileRef} type="file" accept="image/*" hidden aria-label="Photo to try on"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void tryPhoto(f); e.target.value = ""; }} />
        </div>

        <footer className="tryon__foot">
          <div className="swatches" role="group" aria-label="Colour">
            {product.colours.map((c) => (
              <button key={c.name} type="button" className="swatch swatch--btn" style={{ background: c.hex }}
                aria-pressed={c.name === colour} aria-label={c.name} title={c.name} onClick={() => { setPlaying(false); setColour(c.name); }} />
            ))}
            <span className="muted" style={{ marginLeft: 8 }}>{colour}</span>
          </div>
          <div className="tryon__actions">
            {phase === "live" && !footwear ? <button type="button" className="btn btn--ai" onClick={() => void captureLook()}><Icon name="sparkles" size={18} /> Create my look</button> : null}
            {isShow && product.colours.length > 1 ? (
              <button type="button" className="btn btn--ai" aria-pressed={playing} onClick={() => setPlaying((p) => !p)}>
                <Icon name="sparkles" size={18} /> {playing ? "Pause the show" : "Play the show"}
              </button>
            ) : null}
            {showCanvas ? <button type="button" className="btn btn--secondary" onClick={snapshot}>Save {isShow ? "look" : "snapshot"}</button> : null}
            {phase === "live" ? <button type="button" className="btn btn--secondary" onClick={() => { stopCamera(); setPhase("intro"); }}>Stop camera</button> : null}
            {isShow || phase === "photo" ? <>
              <button type="button" className="btn btn--secondary" onClick={() => fileRef.current?.click()}>Another photo</button>
              <button type="button" className="btn btn--secondary" onClick={() => void startCamera()}>Use camera</button>
            </> : null}
            <a className="btn btn--primary" href={`/products/${product.id}`}>View &amp; buy</a>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
