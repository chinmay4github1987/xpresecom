import Link from "next/link";
import { Icon } from "@/components/Icon";
import { IndianEdit } from "@/components/IndianEdit";
import { ProductCard } from "@/components/ProductCard";
import { Collections } from "@/components/store/Collections";
import { StoreExperience } from "@/components/store/StoreExperience";
import { CATEGORIES, listNearbyStores, listProducts } from "@/lib/catalog";

// Live catalog (vendors add products at any time): render on every request, never at build time.
export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [products, stores] = await Promise.all([listProducts(), listNearbyStores()]);
  return (
    <>
      <StoreExperience products={products} />

      <div className="container">
        <IndianEdit products={products} />
        <Collections products={products} />

        <section className="section" aria-labelledby="picked">
          <nav className="chips" aria-label="Categories">
            <Link className="chip" href="/shop">All</Link>
            {CATEGORIES.map((c) => <Link key={c} className="chip" href={`/shop?category=${encodeURIComponent(c)}`}>{c}</Link>)}
          </nav>
          <div className="section__head">
            <Icon name="sparkles" size={22} color="var(--accent-ai)" />
            <h2 id="picked" className="display-l">New this week</h2>
            <Link className="link" href="/shop">See all</Link>
          </div>
          <div className="grid">
            {products.slice(0, 8).map((p) => <ProductCard key={p.id} product={p} />)}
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
