"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { ApiError } from "@/lib/api/client";
import { announceRating, deleteReview, listReviews, writeReview, type ProductReviews, type Review } from "@/lib/api/reviews";
import { readSession, withAccessToken } from "@/lib/session";

const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Loved it"];
const MAX = 1000;

/** Read-only stars, rounded to the nearest half. */
export function Stars({ value, size = 16 }: { value: number; size?: number }) {
  const pct = Math.round(value * 2) * 10;
  return (
    <span className="stars" style={{ fontSize: size }} role="img" aria-label={`${value.toFixed(1)} out of 5 stars`}>
      <span className="stars__base" aria-hidden>★★★★★</span>
      <span className="stars__fill" aria-hidden style={{ width: `${pct}%` }}>★★★★★</span>
    </span>
  );
}

function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [hover, setHover] = useState(0);
  const name = useId();
  const shown = hover || value;
  return (
    <fieldset className="starpick" onMouseLeave={() => setHover(0)}>
      <legend>Your rating</legend>
      <div className="starpick__row">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= shown ? "starpick__star starpick__star--on" : "starpick__star"} onMouseEnter={() => setHover(n)}>
            <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} />
            <span aria-hidden>★</span>
            <span className="sr-only">{`${n} star${n > 1 ? "s" : ""}, ${LABELS[n]}`}</span>
          </label>
        ))}
        <span className="starpick__label" aria-live="polite">{shown ? LABELS[shown] : "Tap a star"}</span>
      </div>
    </fieldset>
  );
}

function initials(name: string) {
  return name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
}

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

function ReviewItem({ r }: { r: Review }) {
  return (
    <li className={r.mine ? "review review--mine" : "review"}>
      <div className="review__who">
        <span className="review__avatar" aria-hidden>{initials(r.author)}</span>
        <div>
          <strong>{r.author}</strong>{r.mine ? <span className="review__you">You</span> : null}
          <div className="muted review__meta">
            {[r.city, dateFmt.format(new Date(r.createdAt)) + (r.edited ? " · edited" : "")].filter(Boolean).join(" · ")}
          </div>
        </div>
      </div>
      <div className="review__head">
        <Stars value={r.rating} size={15} />
        {r.verifiedSize ? <span className="review__verified">✓ Verified buyer · size {r.verifiedSize}</span> : null}
      </div>
      <p className="review__text">{r.comment}</p>
    </li>
  );
}

export function Reviews({ productId }: { productId: string }) {
  const [data, setData] = useState<ProductReviews | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [editing, setEditing] = useState(false);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const session = readSession();
    (async () => {
      if (live) setSignedIn(Boolean(session));
      try {
        const res = (session ? await withAccessToken((t) => listReviews(productId, t)) : null) ?? (await listReviews(productId));
        if (live) setData(res);
      } catch (err) {
        if (live) setFailed((err as Error).message);
      }
    })();
    return () => { live = false; };
  }, [productId]);

  const mine = data?.reviews.find((r) => r.mine);

  function startEdit() {
    setRating(mine?.rating ?? 0);
    setComment(mine?.comment ?? "");
    setErrors({});
    setEditing(true);
  }

  function applied(res: ProductReviews | null) {
    if (!res) {
      setSignedIn(false);
      setErrors({ form: "Your session ended. Sign in again to post your review." });
      return;
    }
    setData(res);
    announceRating(res.summary);
    setEditing(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!rating) local.rating = "Choose from 1 to 5 stars.";
    if (comment.trim().length < 10) local.comment = "Tell other shoppers a little more (at least 10 characters).";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      applied(await withAccessToken((t) => writeReview(t, productId, { rating, comment })));
    } catch (err) {
      setErrors(err instanceof ApiError && Object.keys(err.fieldErrors).length ? err.fieldErrors : { form: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      applied(await withAccessToken((t) => deleteReview(t, productId)));
    } catch (err) {
      setErrors({ form: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const s = data?.summary;
  const top = s ? Math.max(1, ...s.histogram) : 1;

  return (
    <section id="reviews" className="container reviews" aria-labelledby="reviews-title">
      <h2 id="reviews-title" className="display-l reviews__title">Ratings &amp; reviews</h2>
      {failed ? <div role="alert" className="alert alert--error">{failed}</div> : null}
      {!data && !failed ? <p className="muted">Loading reviews…</p> : null}
      {data && s ? (
        <div className="reviews__grid">
          <aside className="reviews__summary" aria-label="Rating summary">
            <div className="reviews__score">
              <span className="reviews__avg">{s.average != null ? s.average.toFixed(1) : "–"}</span>
              <div>
                <Stars value={s.average ?? 0} size={20} />
                <div className="muted">{s.count ? `${s.count.toLocaleString("en-IN")} review${s.count === 1 ? "" : "s"}` : "No reviews yet"}</div>
              </div>
            </div>
            <ul className="ratingbars">
              {s.histogram.map((n, i) => (
                <li key={i} className="ratingbar">
                  <span className="ratingbar__label">{5 - i}★</span>
                  <span className="ratingbar__track" role="meter" aria-valuemin={0} aria-valuemax={s.count || 1} aria-valuenow={n}
                    aria-label={`${5 - i} star reviews`}>
                    <span className="ratingbar__fill" data-stars={5 - i} style={{ width: `${(n / top) * 100}%` }} />
                  </span>
                  <span className="ratingbar__count">{n}</span>
                </li>
              ))}
            </ul>

            {!signedIn ? (
              <p className="reviews__cta"><Link href="/login" className="btn btn--secondary btn--block">Sign in to write a review</Link></p>
            ) : !editing ? (
              <div className="reviews__cta">
                <button type="button" className="btn btn--primary btn--block" onClick={startEdit}>{mine ? "Edit your review" : "Write a review"}</button>
                {mine ? <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => void remove()}>Delete your review</button> : null}
              </div>
            ) : null}
          </aside>

          <div className="reviews__main">
            {editing ? (
              <form className="reviewform" onSubmit={(e) => void submit(e)} noValidate>
                <StarPicker value={rating} onChange={(v) => { setRating(v); setErrors((e) => ({ ...e, rating: "" })); }} />
                {errors.rating ? <div className="field__error">{errors.rating}</div> : null}
                <label className="field">
                  Your review
                  <textarea rows={4} maxLength={MAX} value={comment} aria-invalid={Boolean(errors.comment)}
                    placeholder="How's the fit, fabric and colour? Would you recommend it?"
                    onChange={(e) => setComment(e.target.value)} />
                  <span className="muted reviewform__count">{comment.trim().length}/{MAX}</span>
                  {errors.comment ? <span className="field__error">{errors.comment}</span> : null}
                </label>
                <p className="muted reviewform__note">Shown as your first name and initial, with the city from your profile. If you bought it here, we add the size you received.</p>
                {errors.form ? <div role="alert" className="alert alert--error">{errors.form}</div> : null}
                <div className="reviewform__actions">
                  <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? "Posting…" : mine ? "Update review" : "Post review"}</button>
                  <button type="button" className="btn btn--secondary" onClick={() => setEditing(false)}>Cancel</button>
                </div>
              </form>
            ) : null}
            {data.reviews.length ? (
              <ul className="reviewlist">{data.reviews.map((r) => <ReviewItem key={r.id} r={r} />)}</ul>
            ) : !editing ? (
              <p className="muted">Be the first to review this. Your rating helps other shoppers pick the right size and fit.</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
