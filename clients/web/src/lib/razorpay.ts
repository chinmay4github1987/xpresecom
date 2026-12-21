import type { Order } from "./api/orders";

/** What Razorpay checkout hands back after a successful payment; the server verifies the signature. */
export type RazorpayResult = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };

type RazorpayOptions = {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill?: { name?: string; email?: string; contact?: string };
  theme?: { color: string };
  handler: (result: RazorpayResult) => void;
  modal?: { ondismiss?: () => void };
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open(): void; on(event: "payment.failed", cb: (e: { error?: { description?: string } }) => void): void };
  }
}

const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";
let loading: Promise<void> | null = null;

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("Couldn't load Razorpay checkout. Check your connection and try again."));
    };
    document.body.appendChild(s);
  });
  return loading;
}

/**
 * Opens Razorpay's checkout for an order awaiting payment. Resolves with the result to send to the server,
 * or null if the shopper closed the window. Rejects if the payment failed.
 */
export async function payWithRazorpay(order: Order, prefill: RazorpayOptions["prefill"]): Promise<RazorpayResult | null> {
  if (!order.payment) throw new Error("This order isn't waiting for payment.");
  await loadCheckout();
  const payment = order.payment;
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay!({
      key: payment.keyId,
      order_id: payment.razorpayOrderId,
      amount: payment.amountPaise,
      currency: payment.currency,
      name: "XpresEcom",
      description: `Order ${order.number}`,
      prefill,
      theme: { color: "#E2435A" },
      handler: resolve,
      modal: { ondismiss: () => resolve(null) },
    });
    rzp.on("payment.failed", (e) => reject(new Error(e.error?.description ?? "The payment failed.")));
    rzp.open();
  });
}
