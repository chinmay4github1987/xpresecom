import type { Metadata } from "next";
import { AccountView } from "@/components/AccountView";

export const metadata: Metadata = { title: "Your account" };

export default function AccountPage() {
  return (
    <div className="auth">
      <h1 className="display-l">Your account</h1>
      <AccountView />
    </div>
  );
}
