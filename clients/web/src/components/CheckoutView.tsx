"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { UserProfile } from "@/lib/api/auth";
import { announceCart, getCart, type Cart } from "@/lib/api/cart";
import { ApiError } from "@/lib/api/client";
import { confirmPayment, getPaymentOptions, placeOrder, type PaymentOptions } from "@/lib/api/orders";
import { formatInr } from "@/lib/catalog";
import { payWithRazorpay } from "@/lib/razorpay";
import { loadProfile, withAccessToken } from "@/lib/session";
import { Field } from "./Field";
import { PhoneVerify } from "./PhoneVerify";
import { Totals } from "./Totals";

export const INDIAN_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir",
  "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya",
  "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal",
];

type Loaded = { profile: UserProfile; cart: Cart; options: PaymentOptions };
type State = { status: "loading" } | { status: "signed-out" } | { status: "error"; message: string } | ({ status: "ok" } & Loaded);

export function CheckoutView() {
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<{ text: string; toBag?: boolean } | null>(null);
  const [placing, setPlacing] = useState(false);
  // One key per visit to this page: a double click or retry after a network error can't create two orders.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const onSignedOut = useCallback(() => setState({ status: "signed-out" }), []);

  const load = useCallback(async () => {
    const profile = await loadProfile();
    if (!profile) return setState({ status: "signed-out" });
    const rest = await withAccessToken(async (t) => ({ cart: await getCart(t), options: await getPaymentOptions(t) }));
    if (!rest) return setState({ status: "signed-out" });
    setState({ status: "ok", profile, ...rest });
  }, []);

  useEffect(() => {
    load().catch((err: Error) => setState({ status: "error", message: err.message }));
  }, [load]);

  if (state.status === "loading") return <p className="muted" role="status">Loading checkout…</p>;
  if (state.status === "error") return <div role="alert" className="alert alert--error">{state.message}</div>;
  if (state.status === "signed-out") {
    return <div className="empty"><p style={{ margin: 0 }}>Sign in to check out.</p><Link className="btn btn--primary" href="/login">Sign in</Link></div>;
  }
  const { profile, cart, options } = state;
  if (cart.lines.length === 0) {
    return <div className="empty"><p style={{ margin: 0 }}>Your bag is empty.</p><Link className="btn btn--primary" href="/shop">Start shopping</Link></div>;
  }
  if (!cart.ready) {
    return <div className="empty"><p style={{ margin: 0 }}>Some items in your bag are no longer available.</p><Link className="btn btn--primary" href="/bag">Review bag</Link></div>;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state.status !== "ok") return;
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "").trim();
    setErrors({});
    setProblem(null);
    setPlacing(true);
    try {
      const order = await withAccessToken((t) => placeOrder(t, {
        idempotencyKey,
        paymentMethod: text("paymentMethod") === "ONLINE" ? "ONLINE" : "COD",
        expectedTotal: state.cart.total,
        address: { fullName: text("fullName"), line1: text("line1"), line2: text("line2") || null, city: text("city"), state: text("state"), pincode: text("pincode") },
      }));
      if (!order) return onSignedOut();
      announceCart(0);

      if (order.payment) {
        try {
          const paid = await payWithRazorpay(order, { name: profile.fullName, email: profile.email, contact: order.address.phone });
          if (paid) {
            await withAccessToken((t) => confirmPayment(t, order.id, {
              razorpayOrderId: paid.razorpay_order_id, razorpayPaymentId: paid.razorpay_payment_id, razorpaySignature: paid.razorpay_signature,
            }));
          }
        } catch {
          // The order page shows the payment state and offers "Pay now" again.
        }
      }
      router.push(`/orders/${order.id}?placed=1`);
    } catch (err) {
      setPlacing(false);
      if (!(err instanceof ApiError)) return setProblem({ text: (err as Error).message });
      if (Object.keys(err.fieldErrors).length) return setErrors(err.fieldErrors);
      const type = err.problem?.type ?? "";
      if (type.endsWith("phone-not-verified")) return setState({ ...state, profile: { ...profile, phoneVerified: false } });
      if (type.endsWith("price-changed")) {
        await load();
        return setProblem({ text: err.message });
      }
      setProblem({ text: err.message, toBag: type.endsWith("cart-not-ready") });
    }
  }

  const select = (name: string, label: string, values: string[], error?: string) => (
    <div className="field">
      <label className="field">
        {label}
        <select name={name} required defaultValue="" aria-invalid={error ? true : undefined} aria-describedby={error ? `${name}-error` : undefined}>
          <option value="" disabled>Choose…</option>
          {values.map((v) => <option key={v}>{v}</option>)}
        </select>
      </label>
      {error ? <span id={`${name}-error`} className="field__error">{error}</span> : null}
    </div>
  );

  return (
    <div className="checkout">
      <div className="checkout__panel">
        <section className={`step${profile.phoneVerified ? " step--done" : ""}`} aria-labelledby="phone-heading">
          <h2 id="phone-heading" className="h3">1. Mobile number</h2>
          {profile.phoneVerified ? (
            <div className="line__actions">
              <span>✓ Verified {profile.phone}</span>
              <button type="button" className="link" onClick={() => setState({ ...state, profile: { ...profile, phoneVerified: false } })}>Change</button>
            </div>
          ) : (
            <>
              <p className="muted" style={{ margin: 0 }}>We&apos;ll verify your number with a one-time code. Delivery updates go to this number.</p>
              <PhoneVerify initialPhone={profile.phone} onSignedOut={onSignedOut}
                onVerified={(phone) => setState({ ...state, profile: { ...profile, phone, phoneVerified: true } })} />
            </>
          )}
        </section>

        <form onSubmit={onSubmit} className="checkout__panel" noValidate aria-label="Delivery and payment">
          <section className="step" aria-labelledby="address-heading">
            <h2 id="address-heading" className="h3">2. Delivery address</h2>
            <Field label="Full name" name="fullName" autoComplete="name" defaultValue={profile.fullName} required maxLength={120} error={errors["address.fullName"]} />
            <Field label="House, building and street" name="line1" autoComplete="address-line1" required maxLength={200} error={errors["address.line1"]} />
            <Field label="Area and landmark (optional)" name="line2" autoComplete="address-line2" maxLength={200} error={errors["address.line2"]} />
            <div className="vendor-form__row">
              <Field label="City" name="city" autoComplete="address-level2" required maxLength={80} error={errors["address.city"]} />
              <Field label="PIN code" name="pincode" autoComplete="postal-code" inputMode="numeric" maxLength={6} required error={errors["address.pincode"]} />
            </div>
            {select("state", "State", INDIAN_STATES, errors["address.state"])}
          </section>

          <section className="step" aria-labelledby="payment-heading">
            <h2 id="payment-heading" className="h3">3. Payment</h2>
            <label className="radio-card">
              <input type="radio" name="paymentMethod" value="ONLINE" disabled={!options.online} defaultChecked={options.online} />
              <span><strong>Pay online</strong><br /><span className="muted">UPI, cards, netbanking and wallets via Razorpay{options.online ? "" : " (not set up on this server yet)"}</span></span>
            </label>
            <label className="radio-card">
              <input type="radio" name="paymentMethod" value="COD" defaultChecked={!options.online} />
              <span><strong>Cash on delivery</strong><br /><span className="muted">Pay {formatInr(cart.total)} when it arrives</span></span>
            </label>
            {errors.paymentMethod ? <span className="field__error">{errors.paymentMethod}</span> : null}
          </section>

          {problem ? (
            <div role="alert" className="alert alert--error">{problem.text} {problem.toBag ? <Link href="/bag">Review bag</Link> : null}</div>
          ) : null}
          <button type="submit" className="btn btn--primary btn--block" disabled={placing || !profile.phoneVerified}>
            {placing ? "Placing order…" : `Place order · ${formatInr(cart.total)}`}
          </button>
          {!profile.phoneVerified ? <span className="muted" style={{ fontSize: 12 }}>Verify your mobile number to place the order.</span> : null}
        </form>
      </div>

      <aside className="summary" aria-label="Order summary">
        <strong>{cart.itemCount} {cart.itemCount === 1 ? "item" : "items"}</strong>
        {cart.lines.map((l) => (
          <div key={l.id} className="summary__row" style={{ fontSize: 13 }}>
            <span>{l.product?.name} · {l.colour} · {l.size} × {l.quantity}</span><span>{formatInr(l.lineTotal)}</span>
          </div>
        ))}
        <Totals {...cart} />
      </aside>
    </div>
  );
}
