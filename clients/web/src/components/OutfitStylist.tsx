"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, apiAssetUrl } from "@/lib/api/client";
import { assistantOutfits, type Outfit, type OutfitRequest } from "@/lib/api/assistant";
import { formatInr } from "@/lib/catalog";
import { imageForColour } from "@/lib/store";
import { readSession, withAccessToken } from "@/lib/session";
import { Icon } from "./Icon";

const OCCASIONS: { id: OutfitRequest["occasion"]; label: string; hint: string }[] = [
  { id: "picnic", label: "Picnic / Outdoor", hint: "Breathable, flat shoes" },
  { id: "shopping", label: "Shopping", hint: "Easy-off, comfy walking" },
  { id: "party", label: "Party", hint: "Evening polish" },
];
const DEPARTMENTS: OutfitRequest["department"][] = ["Women", "Men", "Kids"];
const SLOT_LABEL: Record<string, string> = {
  TOP: "Top", BOTTOM: "Bottom", ONE_PIECE: "One-piece", LAYER: "Layer", FOOTWEAR: "Footwear", ACCESSORY: "Accessory",
};

function OutfitCard({ outfit }: { outfit: Outfit }) {
  const total = outfit.pieces.reduce((s, p) => s + p.product.price, 0);
  return (
    <article className="outfit" aria-label={outfit.name}>
      <header className="outfit__head">
        <h2 className="h3 outfit__name">{outfit.name}</h2>
        {outfit.pieces.length ? <span className="outfit__total">{formatInr(total)} for the look</span> : null}
      </header>
      <ol className="outfit__pieces">
        {outfit.pieces.map((p) => {
          const img = imageForColour(p.product, p.colour);
          return (
            <li key={p.product.id} className="piece">
              <Link href={`/products/${p.product.id}`} className="piece__media" aria-label={`View ${p.product.name}`}>
                {img
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={apiAssetUrl(img)} alt="" loading="lazy" />
                  : <span className="muted">No photo</span>}
              </Link>
              <div className="piece__body">
                <span className="piece__slot">{SLOT_LABEL[p.slot] ?? p.slot}</span>
                <Link href={`/products/${p.product.id}`} className="piece__title">{p.product.brand} · {p.product.name}</Link>
                <span className="muted piece__meta">{p.colour} · {formatInr(p.product.price)}</span>
                {p.note ? <span className="piece__note">{p.note}</span> : null}
              </div>
            </li>
          );
        })}
      </ol>
      {outfit.missing.length ? (
        <div className="outfit__missing">
          <strong>Not in our catalog yet</strong>
          <ul>{outfit.missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      ) : null}
      <p className="outfit__why"><Icon name="sparkles" size={14} /> {outfit.why}</p>
    </article>
  );
}

export function OutfitStylist() {
  const [occasion, setOccasion] = useState<OutfitRequest["occasion"]>("shopping");
  const [department, setDepartment] = useState<OutfitRequest["department"]>("Women");
  const [weather, setWeather] = useState("");
  const [aesthetic, setAesthetic] = useState("");
  const [outfits, setOutfits] = useState<Outfit[] | null>(null);
  const [error, setError] = useState<{ text: string; signin?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function styleMe(e: React.FormEvent) {
    e.preventDefault();
    if (!readSession()) return setError({ text: "Sign in to use the stylist.", signin: true });
    setBusy(true);
    setError(null);
    try {
      const res = await withAccessToken((t) => assistantOutfits(t, { occasion, department, weather: weather || undefined, aesthetic: aesthetic || undefined, count: 2 }));
      if (!res) return setError({ text: "Your session ended. Sign in again to use the stylist.", signin: true });
      setOutfits(res.outfits);
    } catch (err) {
      const fields = err instanceof ApiError ? Object.values(err.fieldErrors) : [];
      setError({ text: fields.length ? fields.join(" ") : (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stylist">
      <header className="stylist__intro">
        <span className="eyebrow">AI stylist</span>
        <h1 className="display-l">Dress me for…</h1>
        <p className="muted">Pick the occasion and Xpres puts together complete looks from pieces in our store, with the right shoes and a bag, balanced proportions and a 60-30-10 colour mix.</p>
      </header>

      <form className="stylist__form" onSubmit={(e) => void styleMe(e)}>
        <fieldset className="stylist__group">
          <legend>Occasion</legend>
          <div className="stylist__occasions">
            {OCCASIONS.map((o) => (
              <button key={o.id} type="button" className="occasion" aria-pressed={occasion === o.id} onClick={() => setOccasion(o.id)}>
                <strong>{o.label}</strong><span className="muted">{o.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="stylist__group">
          <legend>Dressing</legend>
          <div className="chips">
            {DEPARTMENTS.map((d) => (
              <button key={d} type="button" className="chip" aria-pressed={department === d} onClick={() => setDepartment(d)}>{d}</button>
            ))}
          </div>
        </fieldset>
        <div className="stylist__row">
          <label className="field">Weather (optional)
            <input value={weather} maxLength={120} placeholder="26°C, mild breeze, mall AC" onChange={(e) => setWeather(e.target.value)} />
          </label>
          <label className="field">Style (optional)
            <input value={aesthetic} maxLength={120} placeholder="Minimalist smart-casual" onChange={(e) => setAesthetic(e.target.value)} />
          </label>
        </div>
        <button type="submit" className="btn btn--ai" disabled={busy}>
          <Icon name="sparkles" size={16} /> {busy ? "Styling your looks…" : "Style me"}
        </button>
      </form>

      {error ? (
        <div role="alert" className="alert alert--error">{error.text} {error.signin ? <Link href="/login">Sign in</Link> : null}</div>
      ) : null}

      {busy ? <div className="stylist__loading" aria-hidden><span /><span /></div> : null}

      {outfits && !busy ? (
        outfits.length ? (
          <section className="stylist__results" aria-label="Your outfits">
            {outfits.map((o) => <OutfitCard key={o.name} outfit={o} />)}
          </section>
        ) : <p className="muted">Nothing in the {department} catalog fits that occasion yet. Try another occasion or department.</p>
      ) : null}
    </div>
  );
}
