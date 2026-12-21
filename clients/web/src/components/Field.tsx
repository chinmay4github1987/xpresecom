import type { InputHTMLAttributes } from "react";

/** Labelled input with an inline error that screen readers announce with the field. */
export function Field({ label, name, error, ...input }: { label: string; name: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const errorId = `${name}-error`;
  return (
    <label className="field">
      {label}
      <input name={name} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} {...input} />
      {error ? <span id={errorId} className="field__error">{error}</span> : null}
    </label>
  );
}
