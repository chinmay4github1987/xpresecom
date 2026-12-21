"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api/client";
import { CATEGORIES, DEPARTMENTS, IMAGE_TYPES, MAX_IMAGES, SIZE_GROUPS, checkImages, createProduct, uploadProductImages, type Colour, type NewProduct, type Product } from "@/lib/catalog";
import { withAccessToken } from "@/lib/session";
import { Field } from "./Field";

type State = { status: "idle" | "saving" } | { status: "saved"; product: Product; photoError?: string } | { status: "error"; message?: string; fieldErrors?: Record<string, string> };

const MAX_COLOURS = 8;
const blankColour = (): Colour => ({ name: "", hex: "#293359" });

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <span id={id} className="field__error">{message}</span> : null;
}

/** Lists a new product for the signed-in vendor. Server validation is authoritative; errors show per field. */
export function AddProductForm({ onListed, onSignedOut }: { onListed: (product: Product) => void; onSignedOut: () => void }) {
  const [state, setState] = useState<State>({ status: "idle" });
  const [colours, setColours] = useState<Colour[]>([blankColour()]);
  const [formKey, setFormKey] = useState(0);
  const photosRef = useRef<HTMLInputElement>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const mrp = text("mrp");
    const product: NewProduct = {
      brand: text("brand"),
      name: text("name"),
      description: text("description") || null,
      department: text("department") as NewProduct["department"],
      category: text("category") as NewProduct["category"],
      price: Number(text("price")),
      mrp: mrp ? Number(mrp) : null,
      sizes: form.getAll("sizes").map(String) as NewProduct["sizes"],
      colours: colours.map((c) => ({ name: c.name.trim(), hex: c.hex })),
      tryOnReady: form.get("tryOnReady") === "on",
    };
    const photos = Array.from(photosRef.current?.files ?? []);
    const photoProblem = checkImages(photos);
    if (photoProblem) return setState({ status: "error", fieldErrors: { images: photoProblem } });

    setState({ status: "saving" });
    try {
      let created = await withAccessToken((token) => createProduct(token, product));
      if (!created) return onSignedOut();
      // The product is live now; photos are a second request. If they fail, keep the listing and say so.
      let photoError: string | undefined;
      if (photos.length) {
        try {
          created = (await withAccessToken((token) => uploadProductImages(token, created!.id, photos))) ?? created;
        } catch (err) {
          photoError = err instanceof ApiError && err.fieldErrors?.images ? err.fieldErrors.images : (err as Error).message;
        }
      }
      onListed(created);
      setState({ status: "saved", product: created, photoError });
      setColours([blankColour()]);
      setFormKey((k) => k + 1); // remounts the uncontrolled inputs, clearing them
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) return setState({ status: "error", fieldErrors: err.fieldErrors });
      if (err instanceof ApiError && err.status === 403) return setState({ status: "error", message: "Only vendor accounts can list products." });
      setState({ status: "error", message: (err as Error).message });
    }
  }

  const errors = state.status === "error" ? state.fieldErrors ?? {} : {};
  const described = (field: string) => (errors[field] ? { "aria-invalid": true, "aria-describedby": `${field}-error` } : {});

  return (
    <form key={formKey} onSubmit={onSubmit} className="vendor-form" aria-labelledby="add-heading">
      <h2 id="add-heading" className="h3">Add a product</h2>
      <Field label="Brand" name="brand" required maxLength={80} error={errors.brand} />
      <Field label="Product name" name="name" required maxLength={120} error={errors.name} />
      <div className="field">
        <label className="field">
          Description (optional)
          <textarea name="description" rows={3} maxLength={2000} {...described("description")} />
        </label>
        <FieldError id="description-error" message={errors.description} />
      </div>
      <div className="vendor-form__row">
        <div className="field">
          <label className="field">
            Department
            <select name="department" required defaultValue="Women" {...described("department")}>
              {DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </label>
          <FieldError id="department-error" message={errors.department} />
        </div>
        <div className="field">
          <label className="field">
            Category
            <select name="category" required defaultValue="" {...described("category")}>
              <option value="" disabled>Choose…</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
          <FieldError id="category-error" message={errors.category} />
        </div>
      </div>
      <div className="vendor-form__row">
        <Field label="Price (₹)" name="price" type="number" inputMode="numeric" min={1} max={10000000} step={1} required error={errors.price} />
        <Field label="MRP (₹, optional)" name="mrp" type="number" inputMode="numeric" min={1} max={10000000} step={1} error={errors.mrp} />
      </div>

      <fieldset className="vendor-form__group" {...described("sizes")}>
        <legend>Sizes</legend>
        {SIZE_GROUPS.map((g) => (
          <div key={g.label} className="chips" role="group" aria-label={g.label}>
            <span className="muted" style={{ fontSize: 12, alignSelf: "center", minWidth: 80 }}>{g.label}</span>
            {g.sizes.map((s) => (
              <label key={s} className="check-chip"><input type="checkbox" name="sizes" value={s} /> {s}</label>
            ))}
          </div>
        ))}
        <FieldError id="sizes-error" message={errors.sizes} />
      </fieldset>

      <fieldset className="vendor-form__group" {...described("colours")}>
        <legend>Colours</legend>
        {colours.map((c, i) => (
          <div key={i} className="colour-row">
            <input type="color" aria-label={`Colour ${i + 1} swatch`} value={c.hex}
              onChange={(e) => setColours((all) => all.map((x, j) => (j === i ? { ...x, hex: e.target.value.toUpperCase() } : x)))} />
            <input aria-label={`Colour ${i + 1} name`} placeholder="e.g. Navy" maxLength={30} value={c.name}
              onChange={(e) => setColours((all) => all.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            {colours.length > 1 ? (
              <button type="button" className="btn btn--secondary" aria-label={`Remove colour ${i + 1}`}
                onClick={() => setColours((all) => all.filter((_, j) => j !== i))}>Remove</button>
            ) : null}
          </div>
        ))}
        {colours.length < MAX_COLOURS ? (
          <button type="button" className="btn btn--secondary" onClick={() => setColours((all) => [...all, blankColour()])}>Add colour</button>
        ) : null}
        <FieldError id="colours-error" message={errors.colours} />
      </fieldset>

      <div className="field">
        <label className="field">
          Photos (optional, up to {MAX_IMAGES}; JPEG, PNG or WebP, 2 MB each; the first is the main photo. A PNG or WebP with a transparent background also dresses the mannequins in the 3D store and works with camera try-on)
          <input ref={photosRef} type="file" name="images" multiple accept={IMAGE_TYPES.join(",")} {...described("images")} />
        </label>
        <FieldError id="images-error" message={errors.images} />
      </div>

      <label className="check-chip" style={{ justifySelf: "start" }}>
        <input type="checkbox" name="tryOnReady" /> Ready for virtual try-on
      </label>

      <button className="btn btn--primary btn--block" type="submit" disabled={state.status === "saving"}>
        {state.status === "saving" ? "Listing…" : "List product"}
      </button>
      {state.status === "saved" ? (
        <div role="status" className="alert alert--ok">
          Listed. <Link href={`/products/${state.product.id}`}>{state.product.name}</Link> is now live in the shop.
        </div>
      ) : null}
      {state.status === "saved" && state.photoError ? (
        <div role="alert" className="alert alert--error">The photos weren&apos;t added: {state.photoError} Try again from your listings.</div>
      ) : null}
      {state.status === "error" && state.message ? <div role="alert" className="alert alert--error">{state.message}</div> : null}
      {state.status === "error" && state.fieldErrors ? <div role="alert" className="alert alert--error">Fix the highlighted fields.</div> : null}
    </form>
  );
}
