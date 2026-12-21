"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./Icon";
import { discountPercent, formatInr, type Product } from "@/lib/catalog";

export function ProductCard({ product }: { product: Product }) {
  const [wished, setWished] = useState(false);
  const off = discountPercent(product.price, product.mrp);
  const extraColours = product.colours.length - 3;

  return (
    <article className="card" aria-label={`${product.brand} ${product.name}`}>
      <div className="card__media">
        <Link href={`/products/${product.id}`} aria-label={`View ${product.name}`}>
          <span className="card__img card__img--front" data-testid="img-front">Front view</span>
          <span className="card__img card__img--back" data-testid="img-back">Back view</span>
        </Link>
        <button type="button" className="card__wish" aria-pressed={wished}
          aria-label={wished ? "Remove from wishlist" : "Add to wishlist"} onClick={() => setWished((w) => !w)}>
          <Icon name="heart" size={16} />
        </button>
        {product.tryOnReady ? (
          <span className="card__tryon"><Icon name="sparkles" size={12} color="var(--accent-ai)" /> Try on</span>
        ) : null}
        <div className="card__quick">
          <Link className="btn btn--secondary" href={`/products/${product.id}`}>Quick view</Link>
          <button type="button" className="btn btn--primary">Add</button>
        </div>
      </div>
      <div>
        <div className="card__brand">{product.brand}</div>
        <div className="card__name">{product.name}</div>
        <div className="price">
          <span className="price__now">{formatInr(product.price)}</span>
          {off > 0 ? <><span className="price__mrp">{formatInr(product.mrp)}</span><span className="price__off">{off}% off</span></> : null}
        </div>
        <div className="swatches" aria-label={`${product.colours.length} colours`}>
          {product.colours.slice(0, 3).map((c) => <span key={c.name} className="swatch" style={{ background: c.hex }} title={c.name} />)}
          {extraColours > 0 ? <span>+{extraColours}</span> : null}
        </div>
      </div>
    </article>
  );
}
