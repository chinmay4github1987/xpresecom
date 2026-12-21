"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api/client";
import { assistantChat, recentTurns, type ChatMessage } from "@/lib/api/assistant";
import { formatInr, type Product } from "@/lib/catalog";
import { readSession, withAccessToken } from "@/lib/session";
import { Icon } from "./Icon";

type Turn = ChatMessage & { products?: Product[] };

const GREETING = "Hi, I'm Xpres. Tell me what you're shopping for, like “a midi dress under ₹2,500” or “something for a wedding”.";

/** "Ask Xpres": floating button that opens a chat with the AI shopping assistant. */
export function AssistantFab() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  return (
    <>
      <button ref={buttonRef} type="button" className="fab" aria-expanded={open} aria-controls={panelId}
        aria-label="Ask Xpres, the AI shopping assistant" onClick={() => (open ? close() : setOpen(true))}>
        <Icon name="sparkles" size={20} /> Ask Xpres
      </button>
      {open ? <AssistantPanel id={panelId} onClose={close} /> : null}
    </>
  );
}

function AssistantPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The panel only renders after a click, so sessionStorage is available here.
  const [signedIn, setSignedIn] = useState(() => readSession() !== null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  // Move focus into the panel when it opens or when the signed-in state changes.
  useEffect(() => {
    (signedIn ? inputRef.current : closeRef.current)?.focus();
  }, [signedIn]);
  // Escape closes the panel wherever focus is.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [turns, busy]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    const next: Turn[] = [...turns, { role: "user", content: text }];
    setTurns(next);
    setDraft("");
    setError(null);
    setBusy(true);
    try {
      const reply = await withAccessToken((token) =>
        assistantChat(token, recentTurns(next.map(({ role, content }) => ({ role, content })))),
      );
      if (!reply) {
        setSignedIn(false);
        return;
      }
      setTurns([...next, { role: "assistant", content: reply.reply, products: reply.products }]);
    } catch (err) {
      // Put the question back so it can be retried as-is.
      setTurns(turns);
      setDraft(text);
      if (err instanceof ApiError && err.status === 429) setError("You're sending messages quickly. Wait a few seconds and try again.");
      else setError((err as Error).message);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div id={id} className="assistant" role="dialog" aria-label="Ask Xpres">
      <header className="assistant__head">
        <Icon name="sparkles" size={18} color="var(--accent-ai)" />
        <strong>Ask Xpres</strong>
        <span className="muted assistant__tag">AI · may make mistakes</span>
        <button ref={closeRef} type="button" className="icon-btn" aria-label="Close Ask Xpres" onClick={onClose}>✕</button>
      </header>

      {signedIn === false ? (
        <div className="assistant__body">
          <p style={{ margin: 0 }}>Sign in to chat with Xpres about styles, sizes and prices.</p>
          <Link className="btn btn--primary btn--block" href="/login" onClick={onClose}>Sign in</Link>
          <Link className="btn btn--secondary btn--block" href="/register" onClick={onClose}>Create account</Link>
        </div>
      ) : (
        <>
          <div className="assistant__body" aria-live="polite">
            <p className="assistant__msg assistant__msg--assistant">{GREETING}</p>
            {turns.map((t, i) => (
              <div key={i} className={`assistant__msg assistant__msg--${t.role}`}>
                <p style={{ margin: 0 }}>{t.content}</p>
                {t.products?.length ? (
                  <ul className="assistant__products">
                    {t.products.map((p) => (
                      <li key={p.id}>
                        <Link href={`/products/${p.id}`} onClick={onClose}>
                          <strong>{p.brand}</strong> {p.name}
                          <span className="muted"> · {formatInr(p.price)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
            {busy ? <p className="muted" role="status" style={{ margin: 0 }}>Xpres is thinking…</p> : null}
            {error ? <div role="alert" className="alert alert--error">{error}</div> : null}
            <div ref={endRef} />
          </div>
          <form className="assistant__form" onSubmit={send}>
            <label className="visually-hidden" htmlFor={`${id}-input`}>Message Xpres</label>
            <textarea id={`${id}-input`} ref={inputRef} rows={2} maxLength={1000} value={draft} placeholder="Ask about styles, sizes, prices…"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }} />
            <button type="submit" className="btn btn--ai" disabled={busy || !draft.trim()}>Send</button>
          </form>
        </>
      )}
    </div>
  );
}
