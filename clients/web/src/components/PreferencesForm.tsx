"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api/client";
import { CLOTHING_SIZES, getCustomerProfile, updateCustomerProfile, type ClothingSize, type CustomerProfile } from "@/lib/api/customer";
import { withAccessToken } from "@/lib/session";
import { Field } from "./Field";

type State =
  | { status: "loading" }
  | { status: "load-error"; message: string }
  | { status: "ready" | "saving" | "saved"; profile: CustomerProfile }
  | { status: "error"; profile: CustomerProfile; message?: string; fieldErrors?: Record<string, string> };

/** Edits the signed-in customer's preferred size and city. Rendered only for a signed-in user. */
export function PreferencesForm({ onSignedOut }: { onSignedOut: () => void }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    withAccessToken((token) => getCustomerProfile(token))
      .then((profile) => (profile ? setState({ status: "ready", profile }) : onSignedOut()))
      .catch((err: Error) => setState({ status: "load-error", message: err.message }));
  }, [onSignedOut]);

  if (state.status === "loading") return <p className="muted" role="status">Loading your preferences…</p>;
  if (state.status === "load-error") return <div role="alert" className="alert alert--error">{state.message}</div>;

  const { profile } = state;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const size = String(form.get("preferredSize") ?? "");
    const city = String(form.get("city") ?? "").trim();
    setState({ status: "saving", profile });
    try {
      const saved = await withAccessToken((token) =>
        updateCustomerProfile(token, { preferredSize: size ? (size as ClothingSize) : null, city: city || null }),
      );
      if (!saved) return onSignedOut();
      setState({ status: "saved", profile: saved });
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) return setState({ status: "error", profile, fieldErrors: err.fieldErrors });
      setState({ status: "error", profile, message: (err as Error).message });
    }
  }

  const errors = state.status === "error" ? state.fieldErrors ?? {} : {};
  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: 16 }} aria-labelledby="prefs-heading">
      <h2 id="prefs-heading" className="h3" style={{ margin: 0 }}>Shopping preferences</h2>
      <div className="field">
        <label className="field">
          Preferred size
          <select name="preferredSize" defaultValue={profile.preferredSize ?? ""} aria-invalid={errors.preferredSize ? true : undefined}
            aria-describedby={errors.preferredSize ? "preferredSize-error" : undefined}>
            <option value="">Not set</option>
            {CLOTHING_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        {errors.preferredSize ? <span id="preferredSize-error" className="field__error">{errors.preferredSize}</span> : null}
      </div>
      <Field label="City" name="city" autoComplete="address-level2" maxLength={80} defaultValue={profile.city ?? ""}
        placeholder="e.g. Bengaluru" error={errors.city} />
      <button className="btn btn--primary btn--block" type="submit" disabled={state.status === "saving"}>
        {state.status === "saving" ? "Saving…" : "Save preferences"}
      </button>
      {state.status === "saved" ? <div role="status" className="alert alert--ok">Preferences saved.</div> : null}
      {state.status === "error" && state.message ? <div role="alert" className="alert alert--error">{state.message}</div> : null}
    </form>
  );
}
