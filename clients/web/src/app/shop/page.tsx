import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/ProductCard";
import { CATEGORIES, searchProducts } from "@/lib/catalog";

// Live catalog (vendors add products at any time): render on every request, never at build time.
export const dynamic = "force-dynamic";

type Search = { department?: string; category?: string; q?: string };
type Props = { searchParams: Promise<Search> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

function heading({ department, category, q }: Search) {
  if (q) return `Results for “${q}”`;
  return [department, category].filter(Boolean).join(" · ") || "All products";
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const s = await searchParams;
  return { title: heading({ department: first(s.department), category: first(s.category), q: first(s.q) }) };
}

export default async function ShopPage({ searchParams }: Props) {
  const raw = await searchParams;
  const query: Search = { department: first(raw.department), category: first(raw.category), q: first(raw.q) };
  const products = await searchProducts(query);
  const withCategory = (category?: string) => {
    const params = new URLSearchParams();
    if (query.department) params.set("department", query.department);
    if (category) params.set("category", category);
    const qs = params.toString();
    return qs ? `/shop?${qs}` : "/shop";
  };

  return (
    <div className="container">
      <section className="section" aria-labelledby="results">
        <h1 id="results" className="display-l">{heading(query)}</h1>
        {query.q ? null : (
          <nav className="chips" aria-label="Categories">
            <Link className="chip" href={withCategory()} aria-current={!query.category ? "page" : undefined}>All</Link>
            {CATEGORIES.map((c) => (
              <Link key={c} className="chip" href={withCategory(c)} aria-current={query.category === c ? "page" : undefined}>{c}</Link>
            ))}
          </nav>
        )}
        {products.length > 0 ? (
          <>
            <p className="muted" style={{ margin: 0 }}>{products.length} {products.length === 1 ? "style" : "styles"}</p>
            <div className="grid">{products.map((p) => <ProductCard key={p.id} product={p} />)}</div>
          </>
        ) : (
          <div className="empty">
            <p style={{ margin: 0 }}>No styles here yet.</p>
            <p className="muted" style={{ margin: 0 }}>
              Nothing matches yet. Vendors add new styles all the time, so check back soon.
            </p>
            <Link className="btn btn--secondary" href="/shop">See all styles</Link>
          </div>
        )}
      </section>
    </div>
  );
}
