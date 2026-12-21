import Link from "next/link";
import { Icon } from "@/components/Icon";
import { ProductCard } from "@/components/ProductCard";
import { listNearbyStores, listProducts } from "@/lib/catalog";

const categories = ["All", "Dresses", "Ethnic wear", "Workwear", "Knitwear", "Coats & jackets", "Shoes", "Bags", "Accessories"];

export default async function HomePage() {
  const [products, stores] = await Promise.all([listProducts(), listNearbyStores()]);
  return (
    <>
      <section className="hero">
        <div className="container hero__inner">
          <div className="hero__copy">
            <span className="overline">Winter edit &apos;26</span>
            <h1 className="display-xl">Layers that move with you</h1>
            <p className="muted" style={{ fontSize: 16, lineHeight: "24px", margin: 0 }}>
              Up to 50% off coats, knits and occasion wear. See every piece on you with virtual try-on before you buy.
            </p>
            <div className="hero__actions">
              <Link className="btn btn--brand" href="/">Shop the edit</Link>
              <button type="button" className="btn btn--ai"><Icon name="sparkles" size={18} /> Try looks on me</button>
            </div>
          </div>
          <div className="hero__image" role="img" aria-label="Winter edit campaign" />
        </div>
      </section>

      <div className="container">
        <section className="section" aria-labelledby="picked">
          <div className="chips" role="toolbar" aria-label="Categories">
            {categories.map((c, i) => <button key={c} type="button" className="chip" aria-pressed={i === 0}>{c}</button>)}
          </div>
          <div className="section__head">
            <Icon name="sparkles" size={22} color="var(--accent-ai)" />
            <h2 id="picked" className="display-l">Picked for you</h2>
            <Link className="link" href="/">See all</Link>
          </div>
          <div className="grid">
            {products.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>

        <section className="section" aria-labelledby="stores">
          <div className="section__head">
            <Icon name="pin" size={22} color="var(--brand-primary)" />
            <h2 id="stores" className="display-l">Stores near you</h2>
            <span className="link">Koramangala 560034</span>
          </div>
          <div className="stores">
            {stores.map((s) => (
              <div key={s.id} className="store">
                <Icon name="store" size={28} color="var(--status-success)" />
                <div style={{ display: "grid", gap: 4 }}>
                  <h3 className="h3">{s.name}</h3>
                  <span className="muted">{s.distanceKm.toFixed(1)} km · {s.hours}</span>
                  <span className="store__meta">{s.note}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
