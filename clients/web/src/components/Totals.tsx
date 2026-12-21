import { formatInr } from "@/lib/catalog";

/** Price breakdown used by the bag, checkout and order pages. */
export function Totals({ subtotal, mrpTotal, deliveryFee, total, freeDeliveryFrom }: {
  subtotal: number; mrpTotal: number; deliveryFee: number; total: number; freeDeliveryFrom?: number;
}) {
  const savings = mrpTotal - subtotal;
  return (
    <>
      <div className="summary__row"><span>Items (MRP)</span><span>{formatInr(mrpTotal)}</span></div>
      {savings > 0 ? <div className="summary__row" style={{ color: "var(--status-success)" }}><span>Discount</span><span>−{formatInr(savings)}</span></div> : null}
      <div className="summary__row"><span>Delivery</span><span>{deliveryFee ? formatInr(deliveryFee) : "Free"}</span></div>
      {deliveryFee && freeDeliveryFrom ? (
        <span className="muted" style={{ fontSize: 12 }}>Add {formatInr(freeDeliveryFrom - subtotal)} more for free delivery.</span>
      ) : null}
      <div className="summary__row summary__row--total"><span>Total</span><span>{formatInr(total)}</span></div>
    </>
  );
}
