"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiError, register } from "@/lib/api/auth";
import { saveSession } from "@/lib/session";
import { Field } from "./Field";

type State = { status: "idle" | "busy" | "error"; message?: string; fieldErrors?: Record<string, string> };

/** Creates a customer (default) or vendor account and signs the new user in. */
export function RegisterForm({ accountType = "CUSTOMER", redirectTo = "/" }: { accountType?: "CUSTOMER" | "VENDOR"; redirectTo?: string }) {
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "idle" });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const phone = String(form.get("phone") ?? "").replace(/[\s-]/g, "");
    setState({ status: "busy" });
    try {
      saveSession(await register({
        fullName: String(form.get("fullName")).trim(),
        email: String(form.get("email")).trim(),
        password: String(form.get("password")),
        ...(phone ? { phone } : {}),
        ...(accountType === "VENDOR" ? { accountType } : {}),
      }));
      router.push(redirectTo);
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) return setState({ status: "error", fieldErrors: err.fieldErrors });
      setState({ status: "error", message: (err as Error).message });
    }
  }

  const errors = state.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: 16 }}>
      <Field label="Full name" name="fullName" autoComplete="name" required maxLength={120} error={errors.fullName} />
      <Field label="Email" name="email" type="email" autoComplete="email" required maxLength={254} error={errors.email} />
      <Field label="Phone (optional)" name="phone" type="tel" autoComplete="tel" placeholder="+919876543210" error={errors.phone} />
      <Field label="Password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128}
        error={errors.password} />
      <span className="muted" style={{ marginTop: -10, fontSize: 12 }}>At least 10 characters.</span>
      <button className="btn btn--primary btn--block" type="submit" disabled={state.status === "busy"}>
        {state.status === "busy" ? "Creating account…" : accountType === "VENDOR" ? "Create vendor account" : "Create account"}
      </button>
      {state.message ? <div role="alert" className="alert alert--error">{state.message}</div> : null}
      <p className="muted" style={{ margin: 0 }}>Already have an account? <Link href="/login">Sign in</Link></p>
    </form>
  );
}
