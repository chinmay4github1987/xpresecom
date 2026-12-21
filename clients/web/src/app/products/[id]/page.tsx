import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BuyBox } from "@/components/BuyBox";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { getProduct, listProducts } from "@/lib/catalog";

type Params = { params: Promise<{ id: string }> };

export async function generateStaticParams() {
  return (await listProducts()).map((p) => ({ id: p.id }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const product = await getProduct((await params).id);
  return { title: product ? `${product.brand} ${product.name}` : "Product not found" };
}

export default async function ProductPage({ params }: Params) {
  const product = await getProduct((await params).id);
  if (!product) notFound();

  return (
    <>
      <nav className="container breadcrumbs" aria-label="Breadcrumb">
        <Link href={`/shop?department=${encodeURIComponent(product.department)}`}>{product.department}</Link>
        {" / "}
        <Link href={`/shop?department=${encodeURIComponent(product.department)}&category=${encodeURIComponent(product.category)}`}>{product.category}</Link>
        {" / "}
        <Link href={`/shop?q=${encodeURIComponent(product.brand)}`}>{product.brand}</Link>
      </nav>
      <div className="container pdp">
        <div className="pdp__gallery">
          <div className="pdp__thumbs" aria-label="Images">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" className="pdp__thumb" aria-current={n === 1} aria-label={`Image ${n} of 5`} />
            ))}
          </div>
          <div className="pdp__main" role="img" aria-label={`${product.name}, front view`}>
            {product.tryOnReady ? (
              <button type="button" className="btn btn--ai"><Icon name="sparkles" size={18} /> Try it on</button>
            ) : null}
          </div>
        </div>
        <BuyBox product={product} />
      </div>
    </>
  );
}
