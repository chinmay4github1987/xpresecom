"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api/client";
import { requestPhoneOtp, verifyPhoneOtp } from "@/lib/api/phone";
import { withAccessToken } from "@/lib/session";
import { Field } from "./Field";

type Stage = { step: "phone" } | { step: "code"; phone: string; resendAt: number };

/** Two steps: send a 6-digit code to the number, then enter it. Calls onVerified with the normalised number. */
export function PhoneVerify({ initialPhone, onVerified, onSignedOut }: {
  initialPhone?: string | null; onVerified: (phone: string) => void; onSignedOut: () => void;
}) {
  const [stage, setStage] = useState<Stage>({ step: "phone" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Ticks only while a resend countdown is showing.
  useEffect(() => {
    if (stage.step !== "code" || stage.resendAt <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [stage]);

  function fail(err: unknown) {
    if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
    else setProblem((err as Error).message);
  }

  async function send(phone: string) {
    setBusy(true);
    setErrors({});
    setMessage(null);
    setProblem(null);
    try {
      const sent = await withAccessToken((t) => requestPhoneOtp(t, phone));
      if (!sent) return onSignedOut();
      setStage({ step: "code", phone: sent.phone, resendAt: Date.now() + sent.resendInSeconds * 1000 });
      setNow(Date.now());
      setMessage(`We sent a 6-digit code to ${sent.phone}. It expires in ${Math.round(sent.expiresInSeconds / 60)} minutes.`);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (stage.step === "phone") return send(String(form.get("phone") ?? ""));
    setBusy(true);
    setErrors({});
    setProblem(null);
    try {
      const done = await withAccessToken((t) => verifyPhoneOtp(t, stage.phone, String(form.get("code") ?? "")));
      if (!done) return onSignedOut();
      onVerified(done.phone);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  const wait = stage.step === "code" ? Math.max(0, Math.ceil((stage.resendAt - now) / 1000)) : 0;

  return (
    <form onSubmit={onSubmit} className="checkout__panel" noValidate>
      {stage.step === "phone" ? (
        <>
          <Field label="Mobile number" name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={initialPhone ?? ""}
            placeholder="98765 43210" required error={errors.phone} />
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Sending…" : "Send code"}</button>
        </>
      ) : (
        <>
          <Field key="code" label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            pattern="[0-9]{6}" required autoFocus error={errors.code} />
          <div className="line__actions">
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Checking…" : "Verify"}</button>
            <button type="button" className="link" disabled={busy || wait > 0} onClick={() => void send(stage.phone)}>
              {wait > 0 ? `Resend in ${wait}s` : "Resend code"}
            </button>
            <button type="button" className="link" onClick={() => { setStage({ step: "phone" }); setMessage(null); setErrors({}); }}>Change number</button>
          </div>
        </>
      )}
      {message ? <div role="status" className="alert alert--ok">{message}</div> : null}
      {problem ? <div role="alert" className="alert alert--error">{problem}</div> : null}
      {process.env.NODE_ENV !== "production" && stage.step === "code" ? (
        <span className="muted" style={{ fontSize: 12 }}>Test setup: SMS isn&apos;t connected, so the code is printed in the commerce-core server log.</span>
      ) : null}
    </form>
  );
}
