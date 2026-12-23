import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

/** Footer pages. Several are honest placeholders for features not built yet, so no link in the shell is dead. */
const pages: Record<string, { title: string; body: string | string[] }> = {
  wishlist: { title: "Wishlist", body: "Hearts you tap on products are kept on this device for now. A synced wishlist arrives with the Cart API in Phase 3." },
  help: { title: "Help", body: "Help centre content is coming soon." },
  returns: { title: "Returns", body: "You can cancel an order from its page until it ships. Returns and exchanges after delivery are coming soon." },
  privacy: { title: "Privacy & try-on data", body: [
    "Camera try-on and the smart mirror work on your device. Your photo or camera picture is handled in your browser and isn't sent to us.",
    "The one exception is \"See it for real\" in the smart mirror, where it's available. It makes an AI picture of you in an outfit, and it only runs if you agree first. Your photo then goes through our server to FASHN, an AI image service. We don't store the photo or the picture.",
    "FASHN says it deletes your photo when the picture is done, or within a day at most, and keeps the picture for up to an hour. It keeps a record of the request without the images, and doesn't use them to train its AI.",
    "\"See it for real\" is for adults, using a photo of themselves. If you'd rather not send your photo, choose \"No, keep my photo here\"; the rest of the mirror works the same.",
  ] },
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
      {[page.body].flat().map((text) => <p key={text} className="muted" style={{ margin: 0 }}>{text}</p>)}
      <Link className="btn btn--primary btn--block" href="/shop">Continue shopping</Link>
    </div>
  );
}
