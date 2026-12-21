"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api/client";
import { advanceOrder, deliverOrder, listOpenOrders, resetDeliveryOtp, STATUS_LABEL, type Order } from "@/lib/api/orders";
import { formatInr } from "@/lib/catalog";
import { loadProfile, withAccessToken } from "@/lib/session";
import { placedDate } from "./OrdersList";

type State = { status: "loading" } | { status: "signed-out" } | { status: "forbidden" } | { status: "error"; message: string } | { status: "ok"; orders: Order[] };

const NEXT: Partial<Record<Order["status"], { to: "PACKED" | "SHIPPED" | "OUT_FOR_DELIVERY"; label: string }>> = {
  CONFIRMED: { to: "PACKED", label: "Mark packed" },
  PACKED: { to: "SHIPPED", label: "Mark shipped" },
  SHIPPED: { to: "OUT_FOR_DELIVERY", label: "Send out for delivery" },
};

/** Operations: move orders through fulfilment; delivery needs the customer's 4-digit code. ADMIN only. */
export function OpsConsole() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    const profile = await loadProfile();
    if (!profile) return setState({ status: "signed-out" });
    if (!profile.roles.includes("ADMIN")) return setState({ status: "forbidden" });
    const orders = await withAccessToken((t) => listOpenOrders(t));
    setState(orders ? { status: "ok", orders } : { status: "signed-out" });
  }, []);

  useEffect(() => {
    (async () => load())().catch((err: Error) => setState({ status: "error", message: err.message }));
  }, [load]);

  if (state.status === "loading") return <p className="muted" role="status">Loading orders…</p>;
  if (state.status === "error") return <div role="alert" className="alert alert--error">{state.message}</div>;
  if (state.status === "signed-out") return <div className="empty"><p style={{ margin: 0 }}>Sign in with an operations account.</p><Link className="btn btn--primary" href="/login">Sign in</Link></div>;
  if (state.status === "forbidden") return <div className="empty"><p style={{ margin: 0 }}>This console is for operations staff.</p></div>;

  const replace = (o: Order) => setState((s) => s.status === "ok"
    ? { status: "ok", orders: o.status === "DELIVERED" ? s.orders.filter((x) => x.id !== o.id) : s.orders.map((x) => (x.id === o.id ? o : x)) }
    : s);

  return (
    <div className="checkout__panel">
      <div className="line__actions">
        <span className="muted">{state.orders.length} open {state.orders.length === 1 ? "order" : "orders"}</span>
        <button type="button" className="link" onClick={() => void load()}>Refresh</button>
      </div>
      {state.orders.length === 0 ? <p className="muted">Nothing to fulfil right now.</p> : null}
      {state.orders.map((o) => <OpsOrder key={o.id} order={o} onChange={replace} />)}
    </div>
  );
}

function OpsOrder({ order, onChange }: { order: Order; onChange: (o: Order) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [delivered, setDelivered] = useState(false);
  const next = NEXT[order.status];

  async function run(call: (t: string) => Promise<Order>) {
    setBusy(true);
    setError(null);
    try {
      const updated = await withAccessToken(call);
      if (updated) {
        if (updated.status === "DELIVERED") setDelivered(true);
        onChange(updated);
      }
    } catch (err) {
      setError(err instanceof ApiError && Object.keys(err.fieldErrors).length ? Object.values(err.fieldErrors).join(" ") : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function onDeliver(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const otp = String(new FormData(e.currentTarget).get("otp") ?? "");
    void run((t) => deliverOrder(t, order.id, otp));
  }

  const a = order.address;
  return (
    <article className="ops-order" aria-label={`Order ${order.number}`}>
      <div className="line__actions" style={{ flexWrap: "wrap" }}>
        <strong>{order.number}</strong>
        <span className="pill">{STATUS_LABEL[order.status]}</span>
        <span className="muted">{placedDate.format(new Date(order.placedAt))} · {formatInr(order.total)} · {order.paymentMethod === "COD" ? "Collect cash" : "Prepaid"}</span>
      </div>
      <span>{order.items.map((i) => `${i.brand} ${i.name} (${i.colour}, ${i.size}) × ${i.quantity}`).join("; ")}</span>
      <span className="muted">{a.fullName}, {a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} {a.pincode} · {a.phone}</span>
      <div className="ops-order__row">
        {next ? (
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void run((t) => advanceOrder(t, order.id, next.to))}>{next.label}</button>
        ) : null}
        {order.status === "OUT_FOR_DELIVERY" ? (
          <form onSubmit={onDeliver} className="ops-order__row">
            <label className="field">
              Customer&apos;s delivery code
              <input name="otp" className="otp-input" inputMode="numeric" maxLength={4} pattern="[0-9]{4}" required autoComplete="off" />
            </label>
            <button type="submit" className="btn btn--primary" disabled={busy}>Confirm delivery</button>
            <button type="button" className="link" disabled={busy} onClick={() => void run((t) => resetDeliveryOtp(t, order.id))}>Issue new code</button>
          </form>
        ) : null}
      </div>
      {delivered ? <div role="status" className="alert alert--ok">Delivered.</div> : null}
      {error ? <div role="alert" className="alert alert--error">{error}</div> : null}
    </article>
  );
}
