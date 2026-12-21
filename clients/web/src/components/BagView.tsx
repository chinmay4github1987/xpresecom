"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiAssetUrl } from "@/lib/api/client";
import { announceCart, getCart, removeCartLine, setCartQuantity, type Cart } from "@/lib/api/cart";
import { formatInr } from "@/lib/catalog";
import { withAccessToken } from "@/lib/session";
import { Totals } from "./Totals";

type State = { status: "loading" } | { status: "signed-out" } | { status: "error"; message: string } | { status: "ok"; cart: Cart };

export function BagView() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [busyLine, setBusyLine] = useState<string | null>(null);
  const [lineError, setLineError] = useState<string | null>(null);

  useEffect(() => {
    withAccessToken((token) => getCart(token))
      .then((cart) => setState(cart ? { status: "ok", cart } : { status: "signed-out" }))
      .catch((err: Error) => setState({ status: "error", message: err.message }));
  }, []);

  async function change(lineId: string, call: (token: string) => Promise<Cart>) {
    setBusyLine(lineId);
    setLineError(null);
    try {
      const cart = await withAccessToken(call);
      if (!cart) return setState({ status: "signed-out" });
      announceCart(cart.itemCount);
      setState({ status: "ok", cart });
    } catch (err) {
      setLineError((err as Error).message);
    } finally {
      setBusyLine(null);
    }
  }

  if (state.status === "loading") return <p className="muted" role="status">Loading your bag…</p>;
  if (state.status === "error") return <div role="alert" className="alert alert--error">{state.message}</div>;
  if (state.status === "signed-out") {
    return (
      <div className="empty">
        <p style={{ margin: 0 }}>Sign in to see your bag.</p>
        <Link className="btn btn--primary" href="/login">Sign in</Link>
      </div>
    );
  }

  const { cart } = state;
  if (cart.lines.length === 0) {
    return (
      <div className="empty">
        <p style={{ margin: 0 }}>Your bag is empty.</p>
        <Link className="btn btn--primary" href="/shop">Start shopping</Link>
      </div>
    );
  }

  return (
    <div className="checkout">
      <section aria-label="Items">
        {cart.lines.map((line) => {
          const p = line.product;
          const busy = busyLine === line.id;
          return (
            <div key={line.id} className="line">
              {p?.images[0]
                // eslint-disable-next-line @next/next/no-img-element
                ? <img className="line__img" src={apiAssetUrl(p.images[0].url)} alt="" />
                : <span className="line__img" />}
              <div className="line__body">
                {p ? <Link href={`/products/${p.id}`}><strong>{p.brand}</strong> {p.name}</Link> : <strong>Unavailable product</strong>}
                <span className="muted">{line.colour} · Size {line.size}</span>
                {line.problem ? <span className="field__error">{line.problem}</span> : null}
                <div className="line__actions">
                  {line.problem ? null : (
                    <span className="qty">
                      <button type="button" aria-label={`Fewer of ${p?.name}`} disabled={busy || line.quantity <= 1}
                        onClick={() => void change(line.id, (t) => setCartQuantity(t, line.id, line.quantity - 1))}>−</button>
                      <span aria-label={`Quantity ${line.quantity}`}>{line.quantity}</span>
                      <button type="button" aria-label={`More of ${p?.name}`} disabled={busy || line.quantity >= 10}
                        onClick={() => void change(line.id, (t) => setCartQuantity(t, line.id, line.quantity + 1))}>+</button>
                    </span>
                  )}
                  <button type="button" className="link" disabled={busy} aria-label={`Remove ${p?.name ?? "item"}`}
                    onClick={() => void change(line.id, (t) => removeCartLine(t, line.id))}>Remove</button>
                </div>
              </div>
              <strong>{line.problem ? "—" : formatInr(line.lineTotal)}</strong>
            </div>
          );
        })}
        {lineError ? <div role="alert" className="alert alert--error" style={{ marginTop: 12 }}>{lineError}</div> : null}
      </section>
      <aside className="summary" aria-label="Order summary">
        <strong>{cart.itemCount} {cart.itemCount === 1 ? "item" : "items"}</strong>
        <Totals {...cart} />
        {cart.ready
          ? <Link className="btn btn--primary btn--block" href="/checkout">Checkout</Link>
          : <span className="field__error">Remove unavailable items to continue.</span>}
      </aside>
    </div>
  );
}
