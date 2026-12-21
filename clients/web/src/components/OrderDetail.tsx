"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiAssetUrl } from "@/lib/api/client";
import { cancelOrder, confirmPayment, getMyOrder, JOURNEY, PAYMENT_LABEL, STATUS_LABEL, type Order } from "@/lib/api/orders";
import { formatInr } from "@/lib/catalog";
import { payWithRazorpay } from "@/lib/razorpay";
import { withAccessToken } from "@/lib/session";
import { placedDate } from "./OrdersList";
import { Totals } from "./Totals";

type State = { status: "loading" } | { status: "signed-out" } | { status: "error"; message: string } | { status: "ok"; order: Order };

/** Polls while the order is moving, so the tracker and the delivery code appear without a reload. */
const POLL_MS = 15_000;

export function OrderDetail({ id, justPlaced }: { id: string; justPlaced: boolean }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const order = await withAccessToken((t) => getMyOrder(t, id));
    setState(order ? { status: "ok", order } : { status: "signed-out" });
  }, [id]);

  useEffect(() => {
    (async () => refresh())().catch((err: Error) => setState({ status: "error", message: err.message }));
  }, [refresh]);

  const live = state.status === "ok" && !["DELIVERED", "CANCELLED"].includes(state.order.status);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => void refresh().catch(() => undefined), POLL_MS);
    return () => clearInterval(t);
  }, [live, refresh]);

  if (state.status === "loading") return <p className="muted" role="status">Loading your order…</p>;
  if (state.status === "error") return <div role="alert" className="alert alert--error">{state.message}</div>;
  if (state.status === "signed-out") {
    return <div className="empty"><p style={{ margin: 0 }}>Sign in to see this order.</p><Link className="btn btn--primary" href="/login">Sign in</Link></div>;
  }
  const { order } = state;

  async function act(call: (t: string) => Promise<Order | null>) {
    setBusy(true);
    setProblem(null);
    try {
      const updated = await withAccessToken(call);
      if (updated) setState({ status: "ok", order: updated });
    } catch (err) {
      setProblem((err as Error).message);
    } finally {
      setBusy(false);
      setConfirmCancel(false);
    }
  }

  const payNow = () => act(async (t) => {
    const paid = await payWithRazorpay(order, { name: order.address.fullName, contact: order.address.phone });
    if (!paid) return null;
    return confirmPayment(t, order.id, {
      razorpayOrderId: paid.razorpay_order_id, razorpayPaymentId: paid.razorpay_payment_id, razorpaySignature: paid.razorpay_signature,
    });
  });

  const reached = JOURNEY.indexOf(order.status);
  const a = order.address;

  return (
    <div className="checkout">
      <div className="checkout__panel">
        {justPlaced && order.status !== "PENDING_PAYMENT" ? (
          <div role="status" className="alert alert--ok">Thank you! Order {order.number} is placed.</div>
        ) : null}
        <div className="line__actions" style={{ flexWrap: "wrap" }}>
          <span className={`pill${order.status === "DELIVERED" ? " pill--good" : ""}`}>{STATUS_LABEL[order.status]}</span>
          <span className="muted">Placed {placedDate.format(new Date(order.placedAt))}</span>
        </div>

        {order.status === "PENDING_PAYMENT" ? (
          <section className="step" aria-label="Payment">
            <strong>Payment of {formatInr(order.total)} is pending.</strong>
            <span className="muted">Your order is reserved. Complete the payment to confirm it.</span>
            <button type="button" className="btn btn--primary" disabled={busy || !order.payment} onClick={() => void payNow()}>
              {busy ? "Opening payment…" : `Pay ${formatInr(order.total)} now`}
            </button>
          </section>
        ) : null}

        {order.status !== "CANCELLED" && order.status !== "PENDING_PAYMENT" ? (
          <ol className="tracker" aria-label="Delivery progress">
            {JOURNEY.map((s, i) => (
              <li key={s} data-done={i <= reached} aria-current={i === reached ? "step" : undefined}>{STATUS_LABEL[s]}</li>
            ))}
          </ol>
        ) : null}

        {order.deliveryOtp ? (
          <div className="otp-box" role="status">
            <span>Your delivery code</span>
            <strong>{order.deliveryOtp}</strong>
            <span className="muted">Share it with the delivery person only when you have the package{order.paymentMethod === "COD" ? ` and have paid ${formatInr(order.total)}` : ""}.</span>
          </div>
        ) : null}

        <section aria-label="Items">
          {order.items.map((item, i) => (
            <div key={i} className="line">
              {item.imageUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img className="line__img" src={apiAssetUrl(item.imageUrl)} alt="" />
                : <span className="line__img" />}
              <div className="line__body">
                <Link href={`/products/${item.productId}`}><strong>{item.brand}</strong> {item.name}</Link>
                <span className="muted">{item.colour} · Size {item.size} · Qty {item.quantity} × {formatInr(item.unitPrice)}</span>
              </div>
              <strong>{formatInr(item.lineTotal)}</strong>
            </div>
          ))}
        </section>

        <section aria-labelledby="timeline-heading">
          <h2 id="timeline-heading" className="h3">Updates</h2>
          <ul className="timeline">
            {[...order.timeline].reverse().map((t, i) => (
              <li key={i}><strong>{STATUS_LABEL[t.status]}</strong> · <span className="muted">{placedDate.format(new Date(t.at))}</span>{t.note ? <><br />{t.note}</> : null}</li>
            ))}
          </ul>
        </section>

        {problem ? <div role="alert" className="alert alert--error">{problem}</div> : null}
        {order.cancellable ? (
          confirmCancel ? (
            <div className="line__actions">
              <span>Cancel this order{order.paymentStatus === "PAID" ? " and refund the payment" : ""}?</span>
              <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void act((t) => cancelOrder(t, order.id))}>Yes, cancel</button>
              <button type="button" className="link" onClick={() => setConfirmCancel(false)}>Keep order</button>
            </div>
          ) : (
            <button type="button" className="btn btn--secondary" style={{ justifySelf: "start" }} onClick={() => setConfirmCancel(true)}>Cancel order</button>
          )
        ) : null}
      </div>

      <aside className="summary" aria-label="Order summary">
        <strong>Order {order.number}</strong>
        <Totals {...order} />
        <div className="summary__row"><span>Payment</span><span>{order.paymentMethod === "COD" ? "Cash on delivery" : "Online"} · {PAYMENT_LABEL[order.paymentStatus]}</span></div>
        <hr className="divider" />
        <strong>Delivering to</strong>
        <span>{a.fullName}<br />{a.line1}{a.line2 ? <>, {a.line2}</> : null}<br />{a.city}, {a.state} {a.pincode}<br />{a.phone}</span>
      </aside>
    </div>
  );
}
