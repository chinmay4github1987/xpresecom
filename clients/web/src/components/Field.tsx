import type { InputHTMLAttributes } from "react";

/**
 * Labelled input with an inline error. The error sits outside the <label> so it is not part of the
 * field's accessible name; aria-describedby makes screen readers announce it with the field.
 */
export function Field({ label, name, error, ...input }: { label: string; name: string; error?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const errorId = `${name}-error`;
  return (
    <div className="field">
      <label className="field">
        {label}
        <input name={name} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} {...input} />
      </label>
      {error ? <span id={errorId} className="field__error">{error}</span> : null}
    </div>
  );
}
