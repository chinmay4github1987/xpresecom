"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { UserProfile } from "@/lib/api/auth";
import { loadProfile, signOut } from "@/lib/session";
import { PreferencesForm } from "./PreferencesForm";

type State = { status: "loading" } | { status: "signed-out" } | { status: "error"; message: string } | { status: "ok"; profile: UserProfile };

const joined = new Intl.DateTimeFormat("en-IN", { dateStyle: "long" });
const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

export function AccountView() {
  const router = useRouter();
  const [state, setState] = useState<State>({ status: "loading" });
  const onSignedOut = useCallback(() => setState({ status: "signed-out" }), []);

  useEffect(() => {
    loadProfile()
      .then((profile) => setState(profile ? { status: "ok", profile } : { status: "signed-out" }))
      .catch((err: Error) => setState({ status: "error", message: err.message }));
  }, []);

  if (state.status === "loading") return <p className="muted" role="status">Loading your account…</p>;
  if (state.status === "error") return <div role="alert" className="alert alert--error">{state.message}</div>;
  if (state.status === "signed-out") {
    return (
      <>
        <p className="muted" style={{ margin: 0 }}>You&apos;re not signed in.</p>
        <Link className="btn btn--primary btn--block" href="/login">Sign in</Link>
        <Link className="btn btn--secondary btn--block" href="/register">Create account</Link>
      </>
    );
  }

  const { profile } = state;
  return (
    <>
      <dl className="details">
        <dt>Name</dt><dd>{profile.fullName}</dd>
        <dt>Email</dt><dd>{profile.email}</dd>
        <dt>Phone</dt><dd>{profile.phone ?? "Not added"}</dd>
        <dt>Account type</dt><dd>{profile.roles.map(titleCase).join(", ")}</dd>
        <dt>Status</dt><dd>{titleCase(profile.status)}</dd>
        <dt>Member since</dt><dd>{joined.format(new Date(profile.createdAt))}</dd>
        <dt>Customer ID</dt><dd className="details__mono">{profile.id}</dd>
      </dl>
      <Link className="btn btn--secondary btn--block" href="/orders">Your orders</Link>
      {profile.roles.includes("ADMIN") ? <Link className="btn btn--secondary btn--block" href="/ops">Deliveries console</Link> : null}
      {profile.roles.includes("VENDOR_STAFF")
        ? <Link className="btn btn--brand btn--block" href="/vendor">Vendor dashboard</Link>
        : <PreferencesForm onSignedOut={onSignedOut} />}
      <Link className="btn btn--primary btn--block" href="/shop">Continue shopping</Link>
      <button
        type="button"
        className="btn btn--secondary btn--block"
        onClick={async () => {
          await signOut();
          router.push("/");
        }}
      >
        Sign out
      </button>
    </>
  );
}
