import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BuyBox } from "@/components/BuyBox";
import Link from "next/link";
import { Gallery } from "@/components/Gallery";
import { Reviews } from "@/components/Reviews";
import { getProduct } from "@/lib/catalog";

// Live catalog (vendors add products at any time): render on every request, never at build time.
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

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
        <Gallery product={product} />
        <BuyBox product={product} />
      </div>
      <Reviews productId={product.id} />
    </>
  );
}
