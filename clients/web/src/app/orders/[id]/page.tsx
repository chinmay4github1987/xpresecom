import type { Metadata } from "next";
import Link from "next/link";
import { OrderDetail } from "@/components/OrderDetail";

export const metadata: Metadata = { title: "Order" };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ placed?: string }> };

export default async function OrderPage({ params, searchParams }: Props) {
  const [{ id }, { placed }] = await Promise.all([params, searchParams]);
  return (
    <div className="container section">
      <nav className="breadcrumbs" aria-label="Breadcrumb"><Link href="/orders">Your orders</Link></nav>
      <h1 className="display-l">Order details</h1>
      <OrderDetail id={id} justPlaced={placed === "1"} />
    </div>
  );
}
