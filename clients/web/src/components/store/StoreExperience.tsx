"use client";

// The landing page's walk-in store. The 3D scene (three.js) is loaded only in the browser, after the page
// is interactive; the tabs, the bay listing, the quick view and the "5D" controls (time of day, motion,
// sound, guided tour, HD) are ordinary HTML over it, so every product in the store can also be reached by
// keyboard and screen reader without the 3D view. The quick view offers "View in your room" (AR) where the
// browser supports it.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiAssetUrl } from "@/lib/api/client";
import { discountPercent, formatInr, type Product } from "@/lib/catalog";
import { BAY_COPY, BAYS, bayOf, groupByBay, imageForColour, type Bay } from "@/lib/store";
import { TIME_LABEL, TIMES, type TimeOfDay } from "@/lib/storeMood";
import { Icon } from "../Icon";
import { SmartMirror } from "../mirror/SmartMirror";
import { TryOn } from "../TryOn";
import type { ArKind } from "./arView";
import type { Quality, StoreItem, StoreScene } from "./StoreScene";

/** A short buzz on phones that support it (Android); silently nothing elsewhere. */
function buzz(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* not allowed: ignore */ }
}

function defaultQuality(): Quality {
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  return coarse || window.innerWidth < 760 ? "standard" : "high";
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function StoreExperience({ products }: { products: Product[] }) {
  // Mannequins, like try-on, need a photo of the garment alone.
  const byBay = useMemo(() => groupByBay(products.filter((p) => p.tryOnReady)), [products]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<StoreScene | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unsupported" | "failed">("loading");
  const [bay, setBay] = useState<Bay | null>(null);
  const [hovered, setHovered] = useState<Product | null>(null);
  const [selected, setSelected] = useState<Product | null>(null);
  const [tryOn, setTryOn] = useState<{ product: Product; colour?: string } | null>(null);
  const [mirror, setMirror] = useState(false);
  const [time, setTime] = useState<TimeOfDay>("noon");
  const [autoTime, setAutoTime] = useState(false);
  const [motion, setMotion] = useState(true);
  const [sound, setSound] = useState(false);
  const [touring, setTouring] = useState(false);
  const [quality, setQuality] = useState<Quality>("standard");
  const [ar, setAr] = useState<ArKind>(null);

  useEffect(() => {
    const viewport = viewportRef.current, tag = tagRef.current;
    if (!viewport || !tag) return;
    let disposed = false;
    (async () => {
      if (!webglAvailable()) return setStatus("unsupported");
      const { StoreScene } = await import("./StoreScene");
      if (disposed) return;
      const items = Object.fromEntries(BAYS.map((b) => [b, byBay[b].map((product): StoreItem => {
        const url = imageForColour(product);
        return { product, bay: b, imageUrl: url ? apiAssetUrl(url) : undefined };
      })])) as Record<Bay, StoreItem[]>;
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      const q = defaultQuality();
      setMotion(!reduced);
      setQuality(q);
      const scene: StoreScene = new StoreScene(viewport, items, {
        onHover: (item) => setHovered(item?.product ?? null),
        onSelect: (item) => {
          setSelected(item.product);
          scene.celebrate(item);
          buzz(15);
        },
        onBay: (b) => {
          setBay(b);
          if (b) buzz(6);
        },
        onMirror: () => setMirror(true),
        onReady: () => setStatus("ready"),
        onTime: setTime,
        onTour: setTouring,
      }, { tag }, reduced, q);
      sceneRef.current = scene;
      const { arSupport } = await import("./arView");
      if (!disposed) setAr(await arSupport());
    })().catch((err) => {
      console.error("3D store failed to start", err);
      if (!disposed) setStatus("failed");
    });
    return () => {
      disposed = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [byBay]);

  // Step up to the product being looked at, and back when its panel closes.
  useEffect(() => { sceneRef.current?.focusOn(selected?.id ?? null); }, [selected]);

  function go(to: Bay | "entrance") {
    setSelected(null);
    sceneRef.current?.goTo(to);
    viewportRef.current?.focus({ preventScroll: true });
  }

  function chooseTime(t: TimeOfDay | "auto") {
    setAutoTime(t === "auto");
    if (t !== "auto") setTime(t);
    sceneRef.current?.setTime(t);
  }

  function toggleSound() {
    const on = !sound;
    setSound(on);
    sceneRef.current?.setSound(on); // inside the click, so the browser lets audio start
  }

  function toggleTour() {
    setSelected(null);
    if (touring) sceneRef.current?.stopTour();
    else sceneRef.current?.startTour();
  }

  const listed = bay ? byBay[bay] : [];
  const fallback = status === "unsupported" || status === "failed";

  return (
    <section className="store3d" aria-label="Walk through the XpresEcom store">
      <div className="store3d__viewport" ref={viewportRef} tabIndex={0} data-status={status}
        aria-label="3D store. Drag to look around, W A S D or arrow keys to walk, double-click the floor to walk there, click a mannequin to see what it wears.">
        <div className="store3d__top">
          <div className="store3d__intro">
            <span className="overline store3d__overline">Winter edit &apos;26 · the flagship</span>
            <h1 className="display-xl store3d__title">Step inside the store</h1>
          </div>
          <nav className="store3d__tabs" aria-label="Departments">
            <button type="button" className="store3d__tab" aria-pressed={bay === null} onClick={() => go("entrance")}>Entrance</button>
            {BAYS.map((b) => (
              <button key={b} type="button" className="store3d__tab" aria-pressed={bay === b} onClick={() => go(b)}>
                {b} <span className="store3d__count">{byBay[b].length}</span>
              </button>
            ))}
            <button type="button" className="store3d__tab store3d__tab--mirror" onClick={() => setMirror(true)}><Icon name="sparkles" size={14} /> Smart mirror</button>
          </nav>
        </div>

        <div ref={tagRef} className="store3d__tag" hidden={!hovered} aria-hidden="true">
          {hovered ? <>
            <strong>{hovered.name}</strong>
            <span>{hovered.brand} · {formatInr(hovered.price)}</span>
            <em>Click to see it</em>
          </> : null}
        </div>

        {status === "loading" ? <div className="store3d__veil" role="status">Opening the doors…</div> : null}
        {fallback ? (
          <div className="store3d__veil store3d__veil--static">
            <p>{status === "unsupported" ? "This browser can't show the 3D store." : "The 3D store couldn't open."} The collections are all below.</p>
          </div>
        ) : null}

        {status === "ready" ? (
          <div className="store3d__dock" role="toolbar" aria-label="Store experience">
            <div className="store3d__seg" role="group" aria-label="Time of day">
              <button type="button" aria-pressed={autoTime} onClick={() => chooseTime("auto")} title="Let the day pass">
                <Icon name="clock" size={14} /> Live
              </button>
              {TIMES.map((t) => (
                <button key={t} type="button" aria-pressed={!autoTime && time === t} onClick={() => chooseTime(t)}>{TIME_LABEL[t]}</button>
              ))}
            </div>
            <button type="button" className="store3d__chip" aria-pressed={motion} onClick={() => { setMotion(!motion); sceneRef.current?.setMotion(!motion); }}>Motion</button>
            <button type="button" className="store3d__chip" aria-pressed={sound} onClick={toggleSound}>Sound</button>
            <button type="button" className="store3d__chip" aria-pressed={touring} onClick={toggleTour}>{touring ? "Stop tour" : "Guided tour"}</button>
            <button type="button" className="store3d__chip" aria-pressed={quality === "high"}
              onClick={() => { const q = quality === "high" ? "standard" : "high"; setQuality(q); sceneRef.current?.setQuality(q); }}
              title="Sharper pixels, shadows and edges">HD</button>
            {autoTime ? <span className="store3d__now" aria-live="polite">{TIME_LABEL[time]}</span> : null}
          </div>
        ) : null}

        {status === "ready" && !selected ? (
          <p className="store3d__help"><Icon name="walk" size={16} /> Drag to look · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows to walk · double-click the floor to walk there</p>
        ) : null}

        {bay && !selected ? (
          <div className="store3d__listing" aria-live="polite">
            <div className="store3d__listing-head">
              <span className="overline store3d__overline">{BAY_COPY[bay].title}</span>
              <Link className="store3d__link" href={BAY_COPY[bay].href}>See all</Link>
            </div>
            <ul>
              {listed.map((p) => (
                <li key={p.id}>
                  <button type="button" className="store3d__item" onClick={() => setSelected(p)}>
                    {p.images[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={apiAssetUrl(p.images[0].url)} alt="" loading="lazy" />
                    ) : <span className="store3d__noimg" />}
                    <span><strong>{p.name}</strong><span>{formatInr(p.price)}</span></span>
                  </button>
                </li>
              ))}
              {!listed.length ? <li className="store3d__empty">New arrivals soon</li> : null}
            </ul>
          </div>
        ) : null}

        {selected ? <QuickView product={selected} ar={ar} onClose={() => setSelected(null)} onTryOn={(colour) => setTryOn({ product: selected, colour })} /> : null}
      </div>
      {mirror ? <SmartMirror products={products} onClose={() => setMirror(false)} /> : null}
      {tryOn ? <TryOn product={tryOn.product} initialColour={tryOn.colour} onClose={() => setTryOn(null)} /> : null}
    </section>
  );
}

function QuickView({ product, ar, onClose, onTryOn }: { product: Product; ar: ArKind; onClose: () => void; onTryOn: (colour?: string) => void }) {
  const [colour, setColour] = useState(product.colours[0]?.name);
  const [arState, setArState] = useState<"idle" | "starting" | "live" | "placed" | "error">("idle");
  const overlayRef = useRef<HTMLDivElement>(null);
  const url = imageForColour(product, colour);
  const off = discountPercent(product.price, product.mrp);
  const bay = bayOf(product);

  async function viewInRoom() {
    if (!bay) return;
    const item = { bay, imageUrl: url ? apiAssetUrl(url) : undefined, label: `${product.brand} ${product.name}` };
    const mod = await import("./arView");
    try {
      setArState("starting");
      if (ar === "quicklook") {
        await mod.openQuickLook(item);
        setArState("idle");
      } else if (overlayRef.current) {
        await mod.startWebXr(item, overlayRef.current, () => setArState("idle"), () => setArState("placed"));
        setArState("live");
      }
    } catch (err) {
      console.error("AR failed to start", err);
      setArState("error");
    }
  }

  return (
    <aside className="store3d__quick" aria-label={`${product.brand} ${product.name}`}>
      <button type="button" className="icon-btn store3d__close" aria-label="Close" onClick={onClose}><Icon name="close" size={20} /></button>
      <div className="store3d__quick-img">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url ? <img src={apiAssetUrl(url)} alt={`${product.name} in ${colour}`} /> : null}
      </div>
      <span className="overline">{product.brand}</span>
      <h2 className="h3" style={{ fontSize: 20, lineHeight: "26px" }}>{product.name}</h2>
      <div className="price">
        <span className="price__now">{formatInr(product.price)}</span>
        {off > 0 ? <><span className="price__mrp">{formatInr(product.mrp)}</span><span className="price__off">{off}% off</span></> : null}
      </div>
      <div className="swatches" role="group" aria-label="Colour">
        {product.colours.map((c) => (
          <button key={c.name} type="button" className="swatch swatch--btn" style={{ background: c.hex }}
            aria-pressed={c.name === colour} aria-label={c.name} title={c.name} onClick={() => setColour(c.name)} />
        ))}
        <span style={{ marginLeft: 6 }}>{colour}</span>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>Sizes {product.sizes.join(" · ")}</p>
      <div className="store3d__quick-actions">
        {product.tryOnReady ? (
          <button type="button" className="btn btn--ai" onClick={() => onTryOn(colour)}><Icon name="camera" size={18} /> Try on with camera</button>
        ) : null}
        {ar && bay ? (
          <button type="button" className="btn btn--secondary" onClick={viewInRoom} disabled={arState === "starting"}>
            <Icon name="cube" size={18} /> {arState === "starting" ? "Opening camera…" : "View in your room"}
          </button>
        ) : null}
        <Link className="btn btn--primary" href={`/products/${product.id}`}>View details</Link>
      </div>
      {arState === "error" ? <p className="muted" role="alert" style={{ margin: 0, fontSize: 13 }}>AR couldn&apos;t start on this device.</p> : null}
      {/* Shown over the camera view during a WebXR session (dom-overlay). */}
      <div ref={overlayRef} className="ar-overlay" hidden={arState !== "live" && arState !== "placed"}>
        <p>{arState === "placed" ? "Tap elsewhere on the floor to move it." : "Point your phone at the floor, then tap to place the display."}</p>
      </div>
    </aside>
  );
}
