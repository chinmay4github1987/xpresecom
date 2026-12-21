import type { Metadata } from "next";
import { RegisterForm } from "@/components/RegisterForm";

export const metadata: Metadata = { title: "Create account" };

export default function RegisterPage() {
  return (
    <div className="auth">
      <h1 className="display-l">Create account</h1>
      <p className="muted" style={{ margin: 0 }}>Save your sizes, wishlist and try-on looks across devices.</p>
      <RegisterForm />
    </div>
  );
}
