import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

/** Honest placeholders for links whose feature has not been built yet, so no link in the shell is dead. */
const pages: Record<string, { title: string; body: string }> = {
  bag: { title: "Your bag", body: "Your bag is empty. The Cart and Checkout APIs arrive in Phase 3." },
  wishlist: { title: "Wishlist", body: "Hearts you tap on products are kept on this device for now. A synced wishlist arrives with the Cart API in Phase 3." },
  help: { title: "Help", body: "Help centre content is coming soon." },
  returns: { title: "Returns", body: "Returns and exchanges arrive with Orders in Phase 3." },
  sell: { title: "Sell on XpresEcom", body: "Vendor onboarding arrives in Phase 2." },
  privacy: { title: "Privacy & try-on data", body: "Try-on consent and data controls arrive with virtual try-on in Phase 5." },
};

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return Object.keys(pages).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  return { title: pages[(await params).slug]?.title ?? "Not found" };
}

export default async function InfoPage({ params }: Params) {
  const page = pages[(await params).slug];
  if (!page) notFound();
  return (
    <div className="auth">
      <h1 className="display-l">{page.title}</h1>
      <p className="muted" style={{ margin: 0 }}>{page.body}</p>
      <Link className="btn btn--primary btn--block" href="/shop">Continue shopping</Link>
    </div>
  );
}
