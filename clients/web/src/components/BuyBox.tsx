"use client";

import { useState } from "react";
import { Icon } from "./Icon";
import { discountPercent, formatInr, type Product } from "@/lib/catalog";

export function BuyBox({ product }: { product: Product }) {
  const [colour, setColour] = useState(product.colours[0]?.name ?? "");
  const [size, setSize] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const off = discountPercent(product.price, product.mrp);

  function addToBag() {
    if (!size) {
      setMessage("Select a size first.");
      return;
    }
    // Cart API arrives in Phase 3; until then this only confirms the selection.
    setMessage(`${product.name} · ${colour} · ${size} selected. Bag opens in Phase 3.`);
  }

  return (
    <section className="pdp__info" aria-label="Buy">
      <div className="h3">{product.brand}</div>
      <h1 className="display-l">{product.name}</h1>
      <div style={{ display: "flex", alignItems: "center", gap: 6 }} className="muted">
        <Icon name="star" size={16} color="var(--status-success)" />
        {product.rating
          ? <>{product.rating.average.toFixed(1)} · {product.rating.count.toLocaleString("en-IN")} ratings</>
          : "No ratings yet"}
      </div>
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
            <button key={s} type="button" className="chip" aria-pressed={s === size} onClick={() => { setSize(s); setMessage(null); }}>{s}</button>
          ))}
        </div>
      </fieldset>

      <div className="pdp__actions">
        <button type="button" className="btn btn--primary" onClick={addToBag}>Add to bag</button>
        <button type="button" className="btn btn--secondary">Wishlist</button>
      </div>
      {message ? <div role="status" className={`alert ${size ? "alert--ok" : "alert--error"}`}>{message}</div> : null}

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
