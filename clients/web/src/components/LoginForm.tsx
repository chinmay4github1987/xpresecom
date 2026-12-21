"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiError, login } from "@/lib/api/auth";
import { saveSession } from "@/lib/session";
import { Field } from "./Field";

type State = { status: "idle" | "busy" | "error"; message?: string; fieldErrors?: Record<string, string> };

export function LoginForm() {
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "idle" });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState({ status: "busy" });
    try {
      saveSession(await login({ email: String(form.get("email")).trim(), password: String(form.get("password")) }));
      router.push("/");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return setState({ status: "error", message: "Email or password is incorrect." });
      if (err instanceof ApiError && err.status === 422) return setState({ status: "error", fieldErrors: err.fieldErrors });
      setState({ status: "error", message: (err as Error).message });
    }
  }

  const errors = state.fieldErrors ?? {};
  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: 16 }}>
      <Field label="Email" name="email" type="email" autoComplete="email" required error={errors.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required error={errors.password} />
      <button className="btn btn--primary btn--block" type="submit" disabled={state.status === "busy"}>
        {state.status === "busy" ? "Signing in…" : "Sign in"}
      </button>
      {state.message ? <div role="alert" className="alert alert--error">{state.message}</div> : null}
      <p className="muted" style={{ margin: 0 }}>New to XpresEcom? <Link href="/register">Create an account</Link></p>
    </form>
  );
}
