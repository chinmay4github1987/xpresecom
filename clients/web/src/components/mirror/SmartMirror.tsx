"use client";

// The smart mirror. The shopper gives it a photo; it finds them in it, scores every piece in the chosen
// department against them (lib/mirrorMatch), and shows them wearing the best match first. Left passes on a piece,
// right puts it in the bag. All of this happens in the browser. The one exception is "See it for real", which
// asks first: with the shopper's consent it sends the photo to an AI try-on service (app/api/tryon).
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ImageSegmenter, PoseLandmarker } from "@mediapipe/tasks-vision";
import { addToCart, announceCart } from "@/lib/api/cart";
import { ApiError, apiAssetUrl } from "@/lib/api/client";
import { aiTryOnEnabled, requestAiTryOn } from "@/lib/api/aiTryOn";
import { formatInr, type Product } from "@/lib/catalog";
import type { Mask } from "@/lib/inflate";
import { colourMatch, matchOf, rankProducts, shapeMatch, type Match, type MirrorPick } from "@/lib/mirrorMatch";
import { readSession, withAccessToken } from "@/lib/session";
import { APPAREL_FRAME, apparelPlacement, bayOf, chooseShoulders, imageForColour, type Placement } from "@/lib/store";
import { Icon } from "../Icon";
import { drawLookShow, garmentMask, STAGE, type Person } from "../tryon/lookShow";
import { loadImage, readPerson, toCanvas } from "../tryon/person";
import { createPose, createSegmenter, headOf, LM, point } from "../tryon/vision";

// Adults only: the mirror re-dresses the person in the photo, which it must not do to a child.
const DEPARTMENTS = ["Women", "Men"] as const;
type Dept = (typeof DEPARTMENTS)[number];
type Phase = "intro" | "scan" | "reel" | "done";
type Note = { kind: "ok" | "error" | "signin"; text: string };

const WIPE_MS = 700;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const clock = () => performance.now();
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const keyOf = (productId: string, colour: string) => `${productId}/${colour}`;

/** Widths of the garment and of the person, in photo pixels, at even steps from the shoulders to about the hips. */
function outlines(garment: Mask | null, body: Float32Array | null, W: number, H: number, at: Placement): { garment: number[]; body: number[] } {
  const out = { garment: [] as number[], body: [] as number[] };
  if (!garment || !body) return out;
  const reach = at.w * APPAREL_FRAME.shoulderSpan * 1.3;
  for (let i = 1; i <= 24; i++) {
    const down = (i / 24) * reach;
    const row = Math.floor(((at.anchorY + down) / at.h) * garment.height);
    let l = -1, r = -1;
    for (let x = 0; x < garment.width; x++) if (garment.inside[row * garment.width + x]) { if (l < 0) l = x; r = x; }
    out.garment.push(l < 0 ? 0 : ((r - l + 1) / garment.width) * at.w);
    const y = Math.round(at.cy + down);
    let bl = -1, br = -1;
    if (y < H) for (let x = Math.max(0, Math.round(at.cx - at.w / 2)); x < Math.min(W, at.cx + at.w / 2); x++) if (body[y * W + x] > 0.5) { if (bl < 0) bl = x; br = x; }
    // A body running off the photo's side can't be measured there.
    out.body.push(bl <= 0 || br >= W - 1 ? 0 : br - bl + 1);
  }
  return out;
}

export function SmartMirror({ products, onClose }: { products: Product[]; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [dept, setDept] = useState<Dept | null>(null);
  const [progress, setProgress] = useState({ percent: 0, label: "" });
  const [error, setError] = useState("");
  const [picks, setPicks] = useState<MirrorPick[]>([]);
  const [index, setIndex] = useState(0);
  const [size, setSize] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<"left" | "right" | null>(null);
  const [added, setAdded] = useState(0);
  const [aiOn, setAiOn] = useState(false);
  const [ai, setAi] = useState<"off" | "asking" | "working">("off");
  /** Which outfits have an AI picture; the pictures themselves are in `real`. */
  const [made, setMade] = useState<string[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [signedIn] = useState(() => typeof window !== "undefined" && !!readSession());

  const dialogRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lookRef = useRef<Person | null>(null);
  const photoRef = useRef<HTMLCanvasElement | null>(null);
  /** AI pictures already made for this photo, by product and colour. */
  const real = useRef(new Map<string, HTMLImageElement>());
  const images = useRef(new Map<string, HTMLImageElement>());
  const scores = useRef(new Map<string, Match>());
  const poseRef = useRef<PoseLandmarker | null>(null);
  const segRef = useRef<ImageSegmenter | null | undefined>(undefined);
  const wipeRef = useRef(0);
  const live = useRef(true);

  const wearable = useMemo(() => products.filter((p) => p.tryOnReady && bayOf(p) === p.department && p.images.length > 0), [products]);
  const pick = phase === "reel" ? picks[index] : undefined;

  useEffect(() => {
    live.current = true;
    dialogRef.current?.focus();
    void aiTryOnEnabled().then((on) => { if (live.current) setAiOn(on); });
    return () => {
      live.current = false;
      cancelAnimationFrame(wipeRef.current);
      poseRef.current?.close();
      segRef.current?.close();
      poseRef.current = null;
      segRef.current = undefined;
    };
  }, []);

  /** Shows the look on the glass; a line of light passes down it and the new outfit appears behind the line. */
  const show = useCallback((p: MirrorPick) => {
    const canvas = canvasRef.current, look = lookRef.current;
    if (!canvas || !look) return;
    cancelAnimationFrame(wipeRef.current);
    const next = document.createElement("canvas");
    const photo = real.current.get(keyOf(p.product.id, p.colour));
    if (photo) {
      next.width = STAGE.width * 2;
      next.height = STAGE.height * 2;
      const k = Math.max(next.width / photo.naturalWidth, next.height / photo.naturalHeight);
      next.getContext("2d")!.drawImage(photo, (next.width - photo.naturalWidth * k) / 2, 0, photo.naturalWidth * k, photo.naturalHeight * k);
    } else drawLookShow(next, look, images.current.get(keyOf(p.product.id, p.colour)) ?? null, null);
    const before = document.createElement("canvas");
    before.width = next.width;
    before.height = next.height;
    before.getContext("2d")!.drawImage(canvas, 0, 0, next.width, next.height);
    canvas.width = next.width;
    canvas.height = next.height;
    const ctx = canvas.getContext("2d")!;
    const { width: w, height: h } = next;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      ctx.drawImage(next, 0, 0);
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / WIPE_MS));
      const y = Math.round((t * t * (3 - 2 * t)) * h);
      ctx.drawImage(before, 0, 0);
      if (y > 0) ctx.drawImage(next, 0, 0, w, y, 0, 0, w, y);
      if (t < 1) {
        const glow = ctx.createLinearGradient(0, y - 140, 0, y + 12);
        glow.addColorStop(0, "rgba(90, 230, 255, 0)");
        glow.addColorStop(0.9, "rgba(90, 230, 255, 0.45)");
        glow.addColorStop(0.93, "rgba(235, 253, 255, 0.95)");
        glow.addColorStop(1, "rgba(90, 230, 255, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, y - 140, w, 152);
        wipeRef.current = requestAnimationFrame(step);
      }
    };
    wipeRef.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => { if (pick) show(pick); }, [pick, show]);

  const pickKey = pick && keyOf(pick.product.id, pick.colour);
  const [shownKey, setShownKey] = useState(pickKey);
  if (shownKey !== pickKey) { // another outfit: put away what was said about the last one
    setShownKey(pickKey);
    if (ai !== "working") setAi("off");
  }

  async function seeForReal() {
    if (!pick || !photoRef.current || ai === "working") return;
    if (!agreed) return setAi("asking");
    const wanted = pick, key = keyOf(pick.product.id, pick.colour);
    setAi("working");
    setNote(null);
    try {
      const photo = await new Promise<Blob | null>((r) => photoRef.current!.toBlob(r, "image/jpeg", 0.92));
      if (!photo) throw new Error("Your photo couldn't be read. Try another one.");
      const src = await withAccessToken((token) => requestAiTryOn(token, { photo, productId: wanted.product.id, colour: wanted.colour }));
      if (!live.current) return;
      if (!src) {
        setAi("off");
        return setNote({ kind: "signin", text: "Sign in to see it for real." });
      }
      real.current.set(key, await loadImage(src));
      setMade((m) => [...m, key]);
      setAi("off");
      show(wanted);
    } catch (err) {
      if (!live.current) return;
      setAi("off");
      setNote({ kind: "error", text: (err as Error).message });
    }
  }

  async function scan(file: File) {
    const pieces = wearable.filter((p) => p.department === dept);
    const report = async (percent: number, label: string) => {
      setProgress({ percent: Math.round(percent), label });
      await nextFrame();
    };
    setError("");
    setPhase("scan");
    try {
      await report(4, "Reading your photo");
      const url = URL.createObjectURL(file);
      const img = await loadImage(url).finally(() => URL.revokeObjectURL(url));
      const still = toCanvas(img, img.naturalWidth, img.naturalHeight);
      const W = still.width, H = still.height;
      const canvas = canvasRef.current;
      if (canvas) {
        // The photo, filling the glass while it is scanned.
        canvas.width = STAGE.width;
        canvas.height = STAGE.height;
        const k = Math.max(STAGE.width / W, STAGE.height / H);
        canvas.getContext("2d")!.drawImage(still, (STAGE.width - W * k) / 2, (STAGE.height - H * k) / 2, W * k, H * k);
      }

      await report(12, "Waking the body scanner");
      poseRef.current ??= await createPose();
      await report(34, "Finding your face and shoulders");
      const marks = poseRef.current.detectForVideo(still, clock()).landmarks[0];
      const head = headOf(marks, W, H);
      const ls = point(marks, LM.L_SHOULDER, W, H, false, 0.3), rs = point(marks, LM.R_SHOULDER, W, H, false, 0.3);
      const shoulders = chooseShoulders(ls && rs ? [ls, rs] : null, head);
      if (!head || !shoulders) throw new Error("I couldn't find a face in that photo. Try one taken from the front, in good light.");

      await report(48, "Tracing your outline");
      if (segRef.current === undefined) segRef.current = await createSegmenter().catch(() => null);
      const { person, mask } = readPerson(still, marks, head, segRef.current);
      const place = apparelPlacement(shoulders[0], shoulders[1]);
      lookRef.current = person;
      photoRef.current = still;

      real.current.clear();
      setMade([]);
      images.current.clear();
      scores.current.clear();
      for (const [i, p] of pieces.entries()) {
        await report(60 + (40 * i) / pieces.length, `Matching ${p.name}`);
        await Promise.all(p.colours.map(async (c) => {
          const src = imageForColour(p, c.name);
          const garment = src ? await loadImage(apiAssetUrl(src), true).catch(() => null) : null;
          if (!garment) return;
          images.current.set(keyOf(p.id, c.name), garment);
          const o = outlines(garmentMask(garment), mask, W, H, place);
          scores.current.set(keyOf(p.id, c.name), matchOf(colourMatch(person.skin, c.hex), shapeMatch(o.garment, o.body)));
        }));
        await pause(90); // long enough to read what is being matched
      }
      if (!live.current) return;
      const shown = pieces.map((p) => ({ ...p, colours: p.colours.filter((c) => scores.current.has(keyOf(p.id, c.name))) }));
      const ranked = rankProducts(shown, (p, c) => scores.current.get(keyOf(p.id, c.name))!);
      if (!ranked.length) throw new Error("The product photos couldn't be loaded. Check your connection and try again.");
      await report(100, "Done");
      setPicks(ranked);
      setIndex(0);
      setAdded(0);
      setNote(null);
      setPhase("reel");
    } catch (err) {
      if (!live.current) return;
      setError((err as Error).message || "The scan didn't work. Try another photo.");
      setPhase("intro");
    }
  }

  function chooseColour(colour: string) {
    if (!pick || ai === "working") return;
    const match = scores.current.get(keyOf(pick.product.id, colour))!;
    setPicks((all) => all.map((p, i) => (i === index ? { ...p, colour, match } : p)));
  }

  function scrollTo(i: number) {
    if (busy || leaving || ai === "working") return;
    setNote(null);
    setIndex((i + picks.length) % picks.length);
  }

  /** Slides the current piece out and takes it off the reel. */
  async function remove(way: "left" | "right") {
    setLeaving(way);
    await pause(260);
    if (!live.current) return;
    const rest = picks.filter((_, i) => i !== index);
    setLeaving(null);
    setPicks(rest);
    setIndex((i) => (i >= rest.length ? 0 : i));
    if (!rest.length) setPhase("done");
  }

  async function reject() {
    if (!pick || busy || leaving || ai === "working") return;
    setNote(null);
    await remove("left");
  }

  async function accept() {
    if (!pick || busy || leaving || ai === "working") return;
    const { product, colour } = pick;
    if (!size || !(product.sizes as string[]).includes(size)) return setNote({ kind: "error", text: "Choose your size, then accept." });
    if (!readSession()) return setNote({ kind: "signin", text: "Sign in to put this in your bag." });
    setBusy(true);
    try {
      const bag = await withAccessToken((token) => addToCart(token, { productId: product.id, colour, size, quantity: 1 }));
      if (!live.current) return;
      if (!bag) return setNote({ kind: "signin", text: "Your session ended. Sign in again to put this in your bag." });
      announceCart(bag.itemCount);
      setAdded((n) => n + 1);
      setNote({ kind: "ok", text: `${product.name} · ${colour} · ${size} is in your bag.` });
      await remove("right");
    } catch (err) {
      const fields = err instanceof ApiError ? Object.values(err.fieldErrors) : [];
      setNote({ kind: "error", text: fields.length ? fields.join(" ") : (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") onClose();
    else if (phase !== "reel" || e.repeat) return;
    else if (e.key === "ArrowLeft") void reject();
    else if (e.key === "ArrowRight") void accept();
    else if (e.key === "ArrowUp") scrollTo(index - 1);
    else if (e.key === "ArrowDown") scrollTo(index + 1);
    else return;
    e.preventDefault();
  }

  const meter = phase === "scan" ? progress.percent : pick?.match.percent ?? 0;
  const glass = phase === "scan" || phase === "reel";

  return createPortal(
    <div className="mirror__backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mirror" role="dialog" aria-modal="true" aria-labelledby="mirror-title" tabIndex={-1} ref={dialogRef} onKeyDown={onKeyDown} data-phase={phase}>
        <header className="mirror__head">
          <h2 id="mirror-title">Smart mirror</h2>
          <button type="button" className="mirror__x" aria-label="Close mirror" onClick={onClose}><Icon name="close" size={20} /></button>
        </header>

        <div className="mirror__row">
          {phase === "reel" ? (
            <button type="button" className="mirror__act mirror__act--no" onClick={() => void reject()} disabled={busy || !!leaving}>
              <Icon name="close" size={30} /><span>Reject</span>
            </button>
          ) : null}

          <div className="mirror__frame">
            <div className="mirror__glass" data-leaving={leaving ?? undefined}>
              <canvas ref={canvasRef} className="mirror__canvas" hidden={!glass}
                role="img" aria-label={pick ? `You wearing the ${pick.product.name} in ${pick.colour}` : "Your photo being scanned"} />
              {phase === "scan" || ai === "working" ? <><div className="mirror__grid" /><div className="mirror__beam" /></> : null}
              <div className="mirror__sheen" />

              {phase === "intro" ? (
                <div className="mirror__panel">
                  <p className="mirror__lead">Upload a photo and I&apos;ll find what suits you.</p>
                  <div className="mirror__chips" role="group" aria-label="Which collection?">
                    {DEPARTMENTS.map((d) => <button key={d} type="button" aria-pressed={dept === d} onClick={() => setDept(d)}>{d}</button>)}
                  </div>
                  <button type="button" className="mirror__cta" disabled={!dept} onClick={() => fileRef.current?.click()}>
                    <Icon name="camera" size={18} /> {dept ? "Upload your photo" : "Choose a collection first"}
                  </button>
                  {error ? <p className="mirror__error" role="alert">{error}</p> : null}
                  <p className="mirror__fine">A front-facing photo works best. Show yourself down to the hips and I can match shape as well as colour. Your photo stays on this device{aiOn ? " unless you ask for an AI picture and agree to send it" : ""}. For adults only: please don&apos;t upload photos of children.</p>
                  {!signedIn ? <p className="mirror__fine"><Link href="/login">Sign in</Link> first if you want accepted pieces to go into your bag.</p> : null}
                </div>
              ) : null}

              {phase === "done" ? (
                <div className="mirror__panel">
                  <p className="mirror__lead">{added ? `${added} ${added === 1 ? "piece" : "pieces"} in your bag.` : "Nothing caught your eye this time."}</p>
                  {added ? <Link className="mirror__cta" href="/bag">Go to your bag</Link> : null}
                  <button type="button" className={added ? "mirror__plain" : "mirror__cta"} onClick={() => { setNote(null); setPhase("intro"); }}>Start again</button>
                </div>
              ) : null}

              {glass ? (
                <div className="mirror__meter" role={phase === "scan" ? "progressbar" : "img"} aria-label={phase === "scan" ? "Scan progress" : `${meter}% match`}
                  aria-valuenow={phase === "scan" ? meter : undefined} aria-valuemin={phase === "scan" ? 0 : undefined} aria-valuemax={phase === "scan" ? 100 : undefined}>
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <circle className="mirror__ticks" cx="50" cy="50" r="46" pathLength={120} />
                    <circle className="mirror__track" cx="50" cy="50" r="38" />
                    <circle className="mirror__value" cx="50" cy="50" r="38" pathLength={100} strokeDasharray={`${meter} 100`} />
                  </svg>
                  <strong>{meter}%</strong>
                  <span>{phase === "scan" ? "scan" : "match"}</span>
                </div>
              ) : null}

              {phase === "scan" ? <p className="mirror__status" role="status">{progress.label}</p> : null}
              {pick && ai === "asking" ? (
                <div className="mirror__panel mirror__panel--ask">
                  <p className="mirror__lead">See it for real?</p>
                  <p className="mirror__fine">To make this picture, your photo is sent to FASHN, an AI image service. FASHN says it deletes the photo once the picture is made, keeps the result for up to an hour, and doesn&apos;t train on it. We don&apos;t store either.</p>
                  <button type="button" className="mirror__cta" onClick={() => { setAgreed(true); setAi("off"); }}>I&apos;m 18 or over, this is me, and I agree</button>
                  <button type="button" className="mirror__plain" onClick={() => setAi("off")}>No, keep my photo here</button>
                </div>
              ) : null}
              {ai === "working" ? <p className="mirror__status" role="status">Making your picture. This takes about half a minute.</p> : null}
              {pickKey && made.includes(pickKey) ? <span className="mirror__ai">AI picture</span> : null}
              {pick && ai !== "asking" && ai !== "working" ? (
                <div className="mirror__info">
                  <strong>{pick.product.name}</strong>
                  <span>{pick.product.brand} · {formatInr(pick.product.price)}</span>
                  <Bar label="Colour on you" value={pick.match.colour} />
                  {pick.match.shape === null ? <span className="mirror__fine">Shape: needs a photo down to the hips</span> : <Bar label="Shape on you" value={pick.match.shape} />}
                </div>
              ) : null}
            </div>
          </div>

          {phase === "reel" ? (
            <button type="button" className="mirror__act mirror__act--yes" onClick={() => void accept()} disabled={busy || !!leaving}>
              <Icon name="check" size={30} /><span>{busy ? "Adding" : "Accept"}</span>
            </button>
          ) : null}
        </div>

        {pick ? (
          <div className="mirror__controls">
            <div className="mirror__chips" role="group" aria-label="Size">
              {pick.product.sizes.map((s) => <button key={s} type="button" aria-pressed={s === size} onClick={() => { setSize(s); setNote(null); }}>{s}</button>)}
            </div>
            <div className="mirror__swatches" role="group" aria-label="Colour">
              {pick.product.colours.map((c) => (
                <button key={c.name} type="button" style={{ background: c.hex }} aria-pressed={c.name === pick.colour} aria-label={c.name} title={c.name} onClick={() => chooseColour(c.name)} />
              ))}
            </div>
          </div>
        ) : null}
        {pick && aiOn && pickKey && !made.includes(pickKey) ? (
          <button type="button" className="mirror__cta" disabled={ai === "working"} onClick={() => void seeForReal()}><Icon name="sparkles" size={18} /> {agreed ? "Make my AI picture" : "See it for real"}</button>
        ) : null}
        {note ? (
          <p className={`mirror__note mirror__note--${note.kind}`} role={note.kind === "error" ? "alert" : "status"}>
            {note.text} {note.kind === "ok" ? <Link href="/bag">View bag</Link> : null}{note.kind === "signin" ? <Link href="/login">Sign in</Link> : null}
          </p>
        ) : null}
        {phase === "reel" ? <Reel picks={picks} index={index} onChoose={scrollTo} /> : null}

        <input ref={fileRef} type="file" accept="image/*" hidden aria-label="Photo for the mirror"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void scan(f); e.target.value = ""; }} />
      </div>
    </div>,
    document.body,
  );
}

function Bar({ label, value }: { label: string; value: number }) {
  return <span className="mirror__bar"><span>{label}</span><i style={{ "--v": `${value}%` } as React.CSSProperties} /><b>{value}%</b></span>;
}

/** The scroll of matches under the glass, best first; the one being worn stays in the middle. */
function Reel({ picks, index, onChoose }: { picks: MirrorPick[]; index: number; onChoose: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current, item = el?.children[index] as HTMLElement | undefined;
    if (el && item) el.scrollTo?.({ left: item.offsetLeft - (el.clientWidth - item.offsetWidth) / 2, behavior: "smooth" });
  }, [index, picks.length]);
  return (
    <div className="mirror__reel" ref={ref} role="group" aria-label="Your matches, best first">
      {picks.map((p, i) => {
        const src = imageForColour(p.product, p.colour);
        return (
          <button key={p.product.id} type="button" aria-pressed={i === index} onClick={() => onChoose(i)} aria-label={`${p.product.name}, ${p.match.percent}% match`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {src ? <img src={apiAssetUrl(src)} alt="" /> : null}
            <span>{p.match.percent}%</span>
          </button>
        );
      })}
    </div>
  );
}
