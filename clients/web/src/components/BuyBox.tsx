"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { addToCart, announceCart } from "@/lib/api/cart";
import { readSession, withAccessToken } from "@/lib/session";
import { REVIEW_EVENT, type ReviewSummary } from "@/lib/api/reviews";
import { Icon } from "./Icon";
import { Stars } from "./Reviews";
import { discountPercent, formatInr, type Product } from "@/lib/catalog";

export function BuyBox({ product }: { product: Product }) {
  const [colour, setColour] = useState(product.colours[0]?.name ?? "");
  const [size, setSize] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: "ok" | "error" | "signin"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const off = discountPercent(product.price, product.mrp);
  const [rating, setRating] = useState(product.rating ?? null);

  // The reviews section below announces the new summary when the shopper posts or deletes a review.
  useEffect(() => {
    const onChange = (e: Event) => {
      const s = (e as CustomEvent<ReviewSummary>).detail;
      setRating(s.average != null && s.count ? { average: s.average, count: s.count } : null);
    };
    window.addEventListener(REVIEW_EVENT, onChange);
    return () => window.removeEventListener(REVIEW_EVENT, onChange);
  }, []);

  async function addToBag() {
    if (!size) return setNote({ kind: "error", text: "Select a size first." });
    if (!readSession()) return setNote({ kind: "signin", text: "Sign in to add items to your bag." });
    setBusy(true);
    try {
      const bag = await withAccessToken((token) => addToCart(token, { productId: product.id, colour, size, quantity: 1 }));
      if (!bag) return setNote({ kind: "signin", text: "Your session ended. Sign in again to add items to your bag." });
      announceCart(bag.itemCount);
      setNote({ kind: "ok", text: `Added ${product.name} · ${colour} · ${size} to your bag.` });
    } catch (err) {
      const fields = err instanceof ApiError ? Object.values(err.fieldErrors) : [];
      setNote({ kind: "error", text: fields.length ? fields.join(" ") : (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="pdp__info" aria-label="Buy">
      <div className="h3">{product.brand}</div>
      <h1 className="display-l">{product.name}</h1>
      <a href="#reviews" className="pdp__rating">
        <Stars value={rating?.average ?? 0} />
        {rating
          ? <>{rating.average.toFixed(1)} · {rating.count.toLocaleString("en-IN")} review{rating.count === 1 ? "" : "s"}</>
          : "No reviews yet · be the first"}
      </a>
      <div className="pdp__price">
        <strong>{formatInr(product.price)}</strong>
        {off > 0 ? <><span className="price__mrp" style={{ fontSize: 16 }}>MRP {formatInr(product.mrp)}</span><span className="price__off" style={{ fontSize: 16 }}>{off}% off</span></> : null}
      </div>
      <span className="muted" style={{ fontSize: 11 }}>Inclusive of all taxes</span>
      {product.description ? <p style={{ margin: 0, lineHeight: "22px" }}>{product.description}</p> : null}
      <hr className="divider" />

      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 8 }}>
        <legend style={{ fontWeight: 600, marginBottom: 8 }}>Colour · {colour}</legend>
        <div style={{ display: "flex", gap: 12 }}>
          {product.colours.map((c) => (
            <button key={c.name} type="button" className="colour" style={{ background: c.hex }}
              aria-pressed={c.name === colour} aria-label={c.name} onClick={() => setColour(c.name)} />
          ))}
        </div>
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 8 }}>
        <legend style={{ fontWeight: 600, marginBottom: 8 }}>Select size</legend>
        <div className="chips">
          {product.sizes.map((s) => (
            <button key={s} type="button" className="chip" aria-pressed={s === size} onClick={() => { setSize(s); setNote(null); }}>{s}</button>
          ))}
        </div>
      </fieldset>

      <div className="pdp__actions">
        <button type="button" className="btn btn--primary" onClick={() => void addToBag()} disabled={busy}>{busy ? "Adding…" : "Add to bag"}</button>
        <button type="button" className="btn btn--secondary">Wishlist</button>
      </div>
      {note ? (
        <div role={note.kind === "error" ? "alert" : "status"} className={`alert ${note.kind === "ok" ? "alert--ok" : "alert--error"}`}>
          {note.text}{" "}
          {note.kind === "ok" ? <Link href="/bag">View bag</Link> : null}
          {note.kind === "signin" ? <Link href="/login">Sign in</Link> : null}
        </div>
      ) : null}

      <div className="availability">
        <Icon name="store" size={26} color="var(--status-success)" />
        <div style={{ display: "grid", gap: 4 }}>
          <strong>Check stock at stores near you</strong>
          <span className="muted">Live store availability arrives with the Inventory API (Phase 2).</span>
        </div>
      </div>
    </section>
  );
}
