import type { Metadata } from "next";
import { OrdersList } from "@/components/OrdersList";

export const metadata: Metadata = { title: "Your orders" };

export default function OrdersPage() {
  return (
    <div className="container section">
      <h1 className="display-l">Your orders</h1>
      <OrdersList />
    </div>
  );
}
