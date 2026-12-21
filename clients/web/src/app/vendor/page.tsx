import type { Metadata } from "next";
import { VendorDashboard } from "@/components/VendorDashboard";

export const metadata: Metadata = { title: "Vendor dashboard" };

export default function VendorPage() {
  return (
    <div className="container">
      <section className="section" aria-labelledby="vendor-heading">
        <h1 id="vendor-heading" className="display-l">Vendor dashboard</h1>
        <VendorDashboard />
      </section>
    </div>
  );
}
