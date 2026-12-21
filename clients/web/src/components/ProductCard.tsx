"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "./Icon";
import { apiAssetUrl } from "@/lib/api/client";
import { discountPercent, formatInr, type Product } from "@/lib/catalog";

export function ProductCard({ product }: { product: Product }) {
  const [wished, setWished] = useState(false);
  const off = discountPercent(product.price, product.mrp);
  const extraColours = product.colours.length - 3;
  const [front, back] = product.images;

  return (
    <article className="card" aria-label={`${product.brand} ${product.name}`}>
      <div className="card__media">
        <Link href={`/products/${product.id}`} aria-label={`View ${product.name}`}>
          {/* Plain <img>: photos come from the API origin and are already sized by the vendor. */}
          {front ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="card__img card__img--front card__photo" src={apiAssetUrl(front.url)} alt="" loading="lazy" data-testid="img-front" />
          ) : <span className="card__img card__img--front" data-testid="img-front">No photo yet</span>}
          {back ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="card__img card__img--back card__photo" src={apiAssetUrl(back.url)} alt="" loading="lazy" data-testid="img-back" />
          ) : null}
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
          <Link className="btn btn--primary" href={`/products/${product.id}`}>Choose size</Link>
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
