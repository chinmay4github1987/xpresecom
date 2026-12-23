"""Turns studio product photos into the catalog's seed images: background removed, framed for try-on.

The sample products' photos are photorealistic studio shots (generated with an image model; see
backend/README.md, "Sample catalogue and its images"), each on a plain, even backdrop. This script
keys out that backdrop and frames the result the way the web app expects:

- apparel: an 800x1000 transparent WebP with the garment's shoulder line at y=180 and the shoulders
  spanning x=292..508 (18% height, 27% width; lib/store.ts APPAREL_FRAME), the anchor the camera try-on and the 3D store use;
- footwear: the pair centred, fitted into 580x420, soles resting at y=700 (FOOTWEAR_FRAME.soleY).

Input files are named <productId>-<NN>.png (NN = colour position, from 01). Run from the repo root:

    python backend/tools/prepare_seed_photos.py SRC_DIR [--sheet contact.png]

Output: backend/apps/commerce-core/src/main/resources/seed/product-images/<productId>/NN.webp plus
manifest.txt, which migration V10 (first install) and V12 (existing databases) read.
"""
import argparse
import os
import re
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

OUT_W, OUT_H = 800, 1000
SHOULDER_Y, SHOULDER_SPAN = 180, 216
SHOE_BOX, SHOE_SOLE_Y = (580, 420), 700
# Products 12..16 are footwear (migration V9); everything else is apparel.
FOOTWEAR = {f"01940000-0000-7000-8000-0000000000{n}" for n in range(12, 17)}
# Strappy garments have no shoulder seams to measure: take the bust width at this share of the garment's
# height and divide by the bust-to-shoulder ratio; the shoulder line is the top of the straps.
STRAPPY = {"01940000-0000-7000-8000-000000000004": (0.16, 0.78)}

ROOT = os.path.join("backend", "apps", "commerce-core", "src", "main", "resources", "seed", "product-images")
NAME = re.compile(r"^(?P<id>[0-9a-f-]{36})-(?P<n>\d{2})\.png$")


def cut_out(img: Image.Image, holes: bool = False, lo: float = 14.0, hi: float = 46.0) -> Image.Image:
    """Alpha from colour distance to the backdrop, only where the backdrop connects to the border.

    Pixels close to the backdrop colour but enclosed by the product (a white collar on a white
    backdrop, say) stay opaque; edge pixels get partial alpha and are un-mixed from the backdrop.
    """
    rgb = np.asarray(img.convert("RGB"), dtype=np.float32)
    border = np.concatenate([rgb[:8].reshape(-1, 3), rgb[-8:].reshape(-1, 3), rgb[:, :8].reshape(-1, 3), rgb[:, -8:].reshape(-1, 3)])
    bg = np.median(border, axis=0)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))

    candidate = dist < hi
    labels, _ = ndimage.label(candidate)
    edge_labels = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    background = np.isin(labels, edge_labels[edge_labels > 0])
    if holes:
        near, _ = ndimage.label(dist < lo * 1.5)
        sizes = np.bincount(near.ravel())
        big = np.zeros(sizes.shape, dtype=bool)
        big[1:] = sizes[1:] >= 150
        background |= ndimage.binary_dilation(big[near], iterations=2) & candidate

    alpha = np.ones(dist.shape, dtype=np.float32)
    ramp = np.clip((dist - lo) / (hi - lo), 0.0, 1.0)
    alpha[background] = ramp[background]
    # Drop specks: keep only components of reasonable size.
    solid = alpha > 0.5
    lab, n = ndimage.label(solid)
    if n > 1:
        sizes = ndimage.sum(solid, lab, range(1, n + 1))
        keep = np.zeros(n + 1, dtype=bool)
        keep[1:] = sizes >= max(400, sizes.max() * 0.002)
        alpha[~keep[lab] & solid] = 0.0
    alpha = ndimage.gaussian_filter(alpha, 0.6)

    a = np.clip(alpha, 1e-3, 1.0)[..., None]
    unmixed = np.clip((rgb - (1.0 - a) * bg) / a, 0, 255)
    out = np.dstack([unmixed, np.clip(alpha * 255, 0, 255)]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def shoulders(alpha: np.ndarray, strappy: tuple[float, float] | None = None) -> tuple[int, int, int]:
    """(y, left, right) of the shoulder line: where the outline stops widening below the neck."""
    rows = np.where(alpha.max(axis=1) > 128)[0]
    top, bottom = rows[0], rows[-1]
    height = bottom - top
    if strappy:
        at, ratio = strappy
        xs = np.where(alpha[top + int(height * at)] > 128)[0]
        centre, half = (xs[0] + xs[-1]) / 2, (xs[-1] - xs[0]) / ratio / 2
        return top, round(centre - half), round(centre + half)
    widths = []
    for y in range(top, top + int(height * 0.14)):
        xs = np.where(alpha[y] > 128)[0]
        widths.append((xs[-1] - xs[0], xs[0], xs[-1]) if len(xs) else (0, 0, 0))
    peak = max(w for w, _, _ in widths)
    for i, (w, l, r) in enumerate(widths):
        if w >= 0.9 * peak:
            return top + i, l, r
    raise ValueError("no shoulder line found")


def frame(cut: Image.Image, footwear: bool, strappy: tuple[float, float] | None = None) -> Image.Image:
    alpha = np.asarray(cut.getchannel("A"))
    canvas = Image.new("RGBA", (OUT_W, OUT_H), (0, 0, 0, 0))
    if footwear:
        x0, y0, x1, y1 = cut.getchannel("A").point(lambda v: 255 if v > 40 else 0).getbbox()
        piece = cut.crop((x0, y0, x1, y1))
        s = min(SHOE_BOX[0] / piece.width, SHOE_BOX[1] / piece.height)
        piece = piece.resize((round(piece.width * s), round(piece.height * s)), Image.LANCZOS)
        canvas.alpha_composite(piece, ((OUT_W - piece.width) // 2, SHOE_SOLE_Y - piece.height))
        return canvas
    y, left, right = shoulders(alpha, strappy)
    s = SHOULDER_SPAN / max(1, right - left)
    scaled = cut.resize((round(cut.width * s), round(cut.height * s)), Image.LANCZOS)
    dx = round(OUT_W / 2 - (left + right) / 2 * s)
    dy = round(SHOULDER_Y - y * s)
    canvas.paste(scaled, (dx, dy), scaled)
    return canvas


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("src")
    ap.add_argument("--out", default=ROOT)
    ap.add_argument("--sheet", help="also write a contact sheet with the try-on guides drawn")
    args = ap.parse_args()

    files = sorted(f for f in os.listdir(args.src) if NAME.match(f))
    if not files:
        print("no <productId>-<NN>.png files in", args.src, file=sys.stderr)
        return 1
    manifest, thumbs = [], []
    for f in files:
        m = NAME.match(f)
        pid, n = m["id"], m["n"]
        out = frame(cut_out(Image.open(os.path.join(args.src, f)), holes=pid in FOOTWEAR), pid in FOOTWEAR, STRAPPY.get(pid))
        os.makedirs(os.path.join(args.out, pid), exist_ok=True)
        out.save(os.path.join(args.out, pid, f"{n}.webp"), "WEBP", quality=86, method=4)
        manifest.append(f"{pid} {n}.webp")
        thumbs.append(out)
        print("wrote", pid, n)

    with open(os.path.join(args.out, "manifest.txt"), "w", newline="\n") as fh:
        fh.write("# productId file (in display order). Generated by backend/tools/prepare_seed_photos.py\n")
        fh.write("\n".join(manifest) + "\n")

    if args.sheet:
        cols, tw, th = 8, 200, 250
        sheet = Image.new("RGB", (cols * tw, -(-len(thumbs) // cols) * th), (60, 64, 72))
        for i, t in enumerate(thumbs):
            cell = Image.new("RGBA", (OUT_W, OUT_H), (236, 232, 226, 255))
            cell.alpha_composite(t)
            d = ImageDraw.Draw(cell)
            d.line([(0, SHOULDER_Y), (OUT_W, SHOULDER_Y)], fill=(220, 40, 40), width=3)
            for x in (OUT_W // 2 - SHOULDER_SPAN // 2, OUT_W // 2 + SHOULDER_SPAN // 2):
                d.line([(x, 0), (x, OUT_H)], fill=(40, 90, 220), width=3)
            sheet.paste(cell.convert("RGB").resize((tw, th)), ((i % cols) * tw, (i // cols) * th))
        sheet.save(args.sheet)
    return 0


if __name__ == "__main__":
    sys.exit(main())
