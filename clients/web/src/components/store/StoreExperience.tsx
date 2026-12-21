"use client";

// The landing page's walk-in store. The 3D scene (three.js) is loaded only in the browser, after the page
// is interactive; the tabs, the bay listing and the quick view are ordinary HTML over it, so every product
// in the store can also be reached by keyboard and screen reader without the 3D view.
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiAssetUrl } from "@/lib/api/client";
import { discountPercent, formatInr, type Product } from "@/lib/catalog";
import { BAY_COPY, BAYS, groupByBay, imageForColour, type Bay } from "@/lib/store";
import { Icon } from "../Icon";
import { TryOn } from "../TryOn";
import type { StoreItem, StoreScene } from "./StoreScene";

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

export function StoreExperience({ products }: { products: Product[] }) {
  const byBay = useMemo(() => groupByBay(products), [products]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const tagRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<StoreScene | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "unsupported" | "failed">("loading");
  const [bay, setBay] = useState<Bay | null>(null);
  const [hovered, setHovered] = useState<Product | null>(null);
  const [selected, setSelected] = useState<Product | null>(null);
  const [tryOn, setTryOn] = useState<{ product: Product; colour?: string } | null>(null);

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
      sceneRef.current = new StoreScene(viewport, items, {
        onHover: (item) => setHovered(item?.product ?? null),
        onSelect: (item) => setSelected(item.product),
        onBay: setBay,
        onReady: () => setStatus("ready"),
      }, { tag }, reduced);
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

  function go(to: Bay | "entrance") {
    setSelected(null);
    sceneRef.current?.goTo(to);
    viewportRef.current?.focus({ preventScroll: true });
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

        {selected ? <QuickView product={selected} onClose={() => setSelected(null)} onTryOn={(colour) => setTryOn({ product: selected, colour })} /> : null}
      </div>
      {tryOn ? <TryOn product={tryOn.product} initialColour={tryOn.colour} onClose={() => setTryOn(null)} /> : null}
    </section>
  );
}

function QuickView({ product, onClose, onTryOn }: { product: Product; onClose: () => void; onTryOn: (colour?: string) => void }) {
  const [colour, setColour] = useState(product.colours[0]?.name);
  const url = imageForColour(product, colour);
  const off = discountPercent(product.price, product.mrp);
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
        <Link className="btn btn--primary" href={`/products/${product.id}`}>View details</Link>
      </div>
    </aside>
  );
}
