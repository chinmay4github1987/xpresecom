"use client";

import { useState } from "react";
import { apiAssetUrl } from "@/lib/api/client";
import type { Product } from "@/lib/catalog";
import { Icon } from "./Icon";
import { TryOn } from "./TryOn";

/** Product photos: thumbnails pick the main image. Placeholder until the vendor uploads one. */
export function Gallery({ product }: { product: Product }) {
  const [index, setIndex] = useState(0);
  const [trying, setTrying] = useState(false);
  const { images } = product;
  const current = images[index];

  return (
    <div className="pdp__gallery">
      {images.length > 1 ? (
        <div className="pdp__thumbs" role="group" aria-label="Images">
          {images.map((img, i) => (
            <button key={img.id} type="button" className="pdp__thumb" aria-current={i === index}
              aria-label={`Image ${i + 1} of ${images.length}`} onClick={() => setIndex(i)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={apiAssetUrl(img.url)} alt="" />
            </button>
          ))}
        </div>
      ) : <div />}
      <div className="pdp__main">
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="pdp__photo" src={apiAssetUrl(current.url)} alt={`${product.name}, image ${index + 1} of ${images.length}`} />
        ) : <span className="pdp__placeholder muted">No photo yet</span>}
        {product.tryOnReady && images.length ? (
          <button type="button" className="btn btn--ai" onClick={() => setTrying(true)}><Icon name="sparkles" size={18} /> Try it on</button>
        ) : null}
        {trying ? <TryOn product={product} onClose={() => setTrying(false)} /> : null}
      </div>
    </div>
  );
}
