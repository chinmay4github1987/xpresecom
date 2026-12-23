// Gives a flat product cut-out a body. The photo's outline is filled like a balloon: wide parts (a skirt, a
// chest) come out deep, narrow ones (sleeves, trouser legs, straps) come out thin and round. The result is a
// half-thickness per grid point, used for the front of the product and mirrored for its back.
// Pure functions over plain arrays, so the store, AR and the tests share them.

/** A photo's opacity on a coarse grid, row by row from the top; 1 inside the product, 0 outside. */
export type Mask = { width: number; height: number; inside: Uint8Array };

/** Share of a photo above which it isn't a cut-out: a picture with its background still in. */
const MAX_COVERAGE = 0.85;

/** Reads the mask from RGBA pixels. Null when the photo has no usable outline (opaque, or empty). */
export function maskFrom(rgba: ArrayLike<number>, width: number, height: number, threshold = 128): Mask | null {
  const inside = new Uint8Array(width * height);
  let count = 0;
  for (let i = 0; i < inside.length; i++) {
    if (rgba[i * 4 + 3] >= threshold) {
      inside[i] = 1;
      count++;
    }
  }
  return count === 0 || count > inside.length * MAX_COVERAGE ? null : { width, height, inside };
}

/** Lowest grid row holding any of the product. */
export function bottomRow(mask: Mask): number {
  for (let i = mask.inside.length - 1; i >= 0; i--) if (mask.inside[i]) return Math.floor(i / mask.width);
  return 0;
}

/**
 * Half-thickness at every grid point, in grid cells; 0 outside the product.
 * Solves ∇²u = −2 inside the outline with u = 0 on it, and takes √u: for a long strip of half-width w that is
 * exactly a half circle of radius w, and it stays smooth where sleeves meet a body.
 */
export function inflate(mask: Mask, iterations = 140): Float32Array {
  const { width: w, height: h, inside } = mask;
  const u = new Float32Array(w * h);
  const relax = 1.9; // successive over-relaxation: converges in far fewer sweeps than plain averaging
  for (let n = 0; n < iterations; n++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!inside[i]) continue;
        const sum = (x > 0 ? u[i - 1] : 0) + (x < w - 1 ? u[i + 1] : 0) + (y > 0 ? u[i - w] : 0) + (y < h - 1 ? u[i + w] : 0);
        u[i] += relax * ((sum + 2) / 4 - u[i]);
      }
    }
  }
  for (let i = 0; i < u.length; i++) u[i] = Math.sqrt(Math.max(0, u[i]));
  return u;
}
