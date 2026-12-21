"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiAssetUrl } from "@/lib/api/client";
import { listMyOrders, STATUS_LABEL, type OrderSummary } from "@/lib/api/orders";
import { formatInr } from "@/lib/catalog";
import { withAccessToken } from "@/lib/session";

type State = { status: "loading" } | { status: "signed-out" } | { status: "error"; message: string } | { status: "ok"; orders: OrderSummary[] };

export const placedDate = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

export function OrdersList() {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    withAccessToken((t) => listMyOrders(t))
      .then((orders) => setState(orders ? { status: "ok", orders } : { status: "signed-out" }))
      .catch((err: Error) => setState({ status: "error", message: err.message }));
  }, []);

  if (state.status === "loading") return <p className="muted" role="status">Loading your orders…</p>;
  if (state.status === "error") return <div role="alert" className="alert alert--error">{state.message}</div>;
  if (state.status === "signed-out") {
    return <div className="empty"><p style={{ margin: 0 }}>Sign in to see your orders.</p><Link className="btn btn--primary" href="/login">Sign in</Link></div>;
  }
  if (state.orders.length === 0) {
    return <div className="empty"><p style={{ margin: 0 }}>No orders yet.</p><Link className="btn btn--primary" href="/shop">Start shopping</Link></div>;
  }
  return (
    <ul className="orders">
      {state.orders.map((o) => (
        <li key={o.id}>
          <Link href={`/orders/${o.id}`}>
            {o.imageUrl
              // eslint-disable-next-line @next/next/no-img-element
              ? <img className="line__img" style={{ width: 56 }} src={apiAssetUrl(o.imageUrl)} alt="" />
              : <span className="line__img" style={{ width: 56 }} />}
            <span style={{ display: "grid", gap: 2 }}>
              <strong>Order {o.number}</strong>
              <span className="muted">{placedDate.format(new Date(o.placedAt))} · {o.itemCount} {o.itemCount === 1 ? "item" : "items"} · {formatInr(o.total)}</span>
            </span>
            <span className={`pill${o.status === "DELIVERED" ? " pill--good" : ""}`}>{STATUS_LABEL[o.status]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
