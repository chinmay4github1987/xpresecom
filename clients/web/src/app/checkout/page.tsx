import type { Metadata } from "next";
import { CheckoutView } from "@/components/CheckoutView";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return (
    <div className="container section">
      <h1 className="display-l">Checkout</h1>
      <CheckoutView />
    </div>
  );
}
