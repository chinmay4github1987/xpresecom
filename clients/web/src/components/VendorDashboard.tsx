"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiAssetUrl, ApiError } from "@/lib/api/client";
import { IMAGE_TYPES, MAX_IMAGES, checkImages, formatInr, listMyProducts, uploadProductImages, type Product } from "@/lib/catalog";
import { loadProfile, withAccessToken } from "@/lib/session";
import { AddProductForm } from "./AddProductForm";

type State =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "not-vendor" }
  | { status: "error"; message: string }
  | { status: "ok"; products: Product[] };

export function VendorDashboard() {
  const [state, setState] = useState<State>({ status: "loading" });
  const onSignedOut = useCallback(() => setState({ status: "signed-out" }), []);

  useEffect(() => {
    (async () => {
      const profile = await loadProfile();
      if (!profile) return setState({ status: "signed-out" });
      if (!profile.roles.includes("VENDOR_STAFF")) return setState({ status: "not-vendor" });
      const products = await withAccessToken((token) => listMyProducts(token));
      setState(products ? { status: "ok", products } : { status: "signed-out" });
    })().catch((err: Error) => setState({ status: "error", message: err.message }));
  }, []);

  if (state.status === "loading") return <p className="muted" role="status">Loading your dashboard…</p>;
  if (state.status === "error") return <div role="alert" className="alert alert--error">{state.message}</div>;
  if (state.status === "signed-out") {
    return (
      <div className="empty">
        <p style={{ margin: 0 }}>Sign in with your vendor account to manage listings.</p>
        <Link className="btn btn--primary" href="/login">Sign in</Link>
        <Link className="link" href="/sell">New here? Create a vendor account</Link>
      </div>
    );
  }
  if (state.status === "not-vendor") {
    return (
      <div className="empty">
        <p style={{ margin: 0 }}>This dashboard is for vendor accounts. You&apos;re signed in as a customer.</p>
        <Link className="btn btn--secondary" href="/sell">How to sell on XpresEcom</Link>
      </div>
    );
  }

  return (
    <div className="vendor">
      <AddProductForm
        onSignedOut={onSignedOut}
        onListed={(product) => setState((s) => (s.status === "ok" ? { status: "ok", products: [product, ...s.products] } : s))}
      />
      <section aria-labelledby="listings-heading" style={{ display: "grid", gap: 12, alignContent: "start" }}>
        <h2 id="listings-heading" className="h3">Your listings ({state.products.length})</h2>
        {state.products.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>No products yet. Add your first one and it goes live in the shop straight away.</p>
        ) : (
          <ul className="listings">
            {state.products.map((p) => (
              <Listing key={p.id} product={p} onSignedOut={onSignedOut}
                onChanged={(updated) => setState((s) => (s.status === "ok"
                  ? { status: "ok", products: s.products.map((x) => (x.id === updated.id ? updated : x)) } : s))} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Listing({ product: p, onChanged, onSignedOut }: { product: Product; onChanged: (p: Product) => void; onSignedOut: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const room = MAX_IMAGES - p.images.length;

  async function addPhotos(input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length) return;
    const problem = checkImages(files, p.images.length);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const updated = await withAccessToken((token) => uploadProductImages(token, p.id, files));
      if (!updated) return onSignedOut();
      onChanged(updated);
    } catch (err) {
      setError(err instanceof ApiError && err.fieldErrors?.images ? err.fieldErrors.images : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <li>
      <Link href={`/products/${p.id}`}><strong>{p.brand}</strong> {p.name}</Link>
      <span className="muted">{p.department} / {p.category} · {formatInr(p.price)} · {p.sizes.join(", ")}</span>
      <div className="vendor-photos">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {p.images.map((img) => <img key={img.id} src={apiAssetUrl(img.url)} alt="" />)}
        {room > 0 ? (
          <label className="check-chip">
            {busy ? "Uploading…" : p.images.length ? "Add photos" : "Add photos (none yet)"}
            <input type="file" multiple accept={IMAGE_TYPES.join(",")} disabled={busy} className="visually-hidden"
              aria-label={`Add photos to ${p.name}`} onChange={(e) => void addPhotos(e.currentTarget)} />
          </label>
        ) : <span className="muted">{MAX_IMAGES} photos (the maximum)</span>}
      </div>
      {error ? <span role="alert" className="field__error">{error}</span> : null}
    </li>
  );
}
