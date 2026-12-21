import type { Metadata } from "next";
import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="auth">
      <h1 className="display-l">Sign in</h1>
      <p className="muted" style={{ margin: 0 }}>Save your sizes, wishlist and try-on looks across devices.</p>
      <LoginForm />
    </div>
  );
}
