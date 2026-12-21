import type { Metadata } from "next";
import { OpsConsole } from "@/components/OpsConsole";

export const metadata: Metadata = { title: "Operations", robots: { index: false } };

export default function OpsPage() {
  return (
    <div className="container section">
      <h1 className="display-l">Deliveries</h1>
      <OpsConsole />
    </div>
  );
}
