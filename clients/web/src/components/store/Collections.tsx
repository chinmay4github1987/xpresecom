import Link from "next/link";
import { ProductCard } from "../ProductCard";
import { formatInr, type Product } from "@/lib/catalog";
import { BAY_COPY, BAYS, groupByBay } from "@/lib/store";

/** The store's departments as a dashboard of collections: a headline, a few numbers and the pieces. */
export function Collections({ products }: { products: Product[] }) {
  const byBay = groupByBay(products, 4);
  const all = groupByBay(products, Number.MAX_SAFE_INTEGER);
  return (
    <section className="section" aria-labelledby="collections">
      <div className="section__head">
        <h2 id="collections" className="display-l">Premium collections</h2>
        <Link className="link" href="/shop">Shop everything</Link>
      </div>
      {BAYS.map((bay) => {
        const items = all[bay];
        if (!items.length) return null;
        const from = Math.min(...items.map((p) => p.price));
        const rated = items.filter((p) => p.rating);
        const rating = rated.length ? rated.reduce((s, p) => s + p.rating!.average, 0) / rated.length : null;
        const tryOn = items.filter((p) => p.tryOnReady).length;
        return (
          <article key={bay} className="collection" aria-labelledby={`col-${bay}`}>
            <header className="collection__head">
              <div>
                <span className="overline">{bay}</span>
                <h3 id={`col-${bay}`} className="collection__title">{BAY_COPY[bay].title}</h3>
                <p className="muted" style={{ margin: 0 }}>{BAY_COPY[bay].blurb}</p>
              </div>
              <dl className="collection__stats">
                <div><dt>Pieces</dt><dd>{items.length}</dd></div>
                <div><dt>From</dt><dd>{formatInr(from)}</dd></div>
                {rating ? <div><dt>Avg rating</dt><dd>{rating.toFixed(1)}★</dd></div> : null}
                <div><dt>Try-on ready</dt><dd>{tryOn}</dd></div>
              </dl>
              <Link className="btn btn--secondary" href={BAY_COPY[bay].href}>See all {bay.toLowerCase()}</Link>
            </header>
            <div className="grid">
              {byBay[bay].map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          </article>
        );
      })}
    </section>
  );
}
