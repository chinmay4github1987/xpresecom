import type { Metadata } from "next";
import { RegisterForm } from "@/components/RegisterForm";

export const metadata: Metadata = { title: "Sell on XpresEcom" };

export default function SellPage() {
  return (
    <div className="auth">
      <h1 className="display-l">Sell on XpresEcom</h1>
      <p className="muted" style={{ margin: 0 }}>
        Create a vendor account to list your styles. They appear in the shop, search and Ask Xpres as soon as you add them.
      </p>
      <RegisterForm accountType="VENDOR" redirectTo="/vendor" />
    </div>
  );
}
