"use client";

import { useState, type FormEvent } from "react";
import { ApiError, login } from "@/lib/api/auth";

export function LoginForm({ onSignedIn }: { onSignedIn?: (accessToken: string) => void }) {
  const [state, setState] = useState<{ status: "idle" | "busy" | "ok" | "error"; message?: string }>({ status: "idle" });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setState({ status: "busy" });
    try {
      const tokens = await login({ email: String(form.get("email")), password: String(form.get("password")) });
      // Access token stays in memory only; refresh handling moves to an httpOnly cookie via a BFF route in Phase 1b.
      onSignedIn?.(tokens.accessToken);
      setState({ status: "ok", message: "Signed in." });
    } catch (err) {
      const message = err instanceof ApiError && err.status === 401 ? "Email or password is incorrect." : (err as Error).message;
      setState({ status: "error", message });
    }
  }

  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: 16 }} noValidate>
      <label className="field">Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label className="field">Password
        <input name="password" type="password" autoComplete="current-password" required minLength={10} />
      </label>
      <button className="btn btn--primary btn--block" type="submit" disabled={state.status === "busy"}>
        {state.status === "busy" ? "Signing in…" : "Sign in"}
      </button>
      {state.status === "error" ? <div role="alert" className="alert alert--error">{state.message}</div> : null}
      {state.status === "ok" ? <div role="status" className="alert alert--ok">{state.message}</div> : null}
    </form>
  );
}
