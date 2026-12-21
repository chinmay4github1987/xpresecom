# XpresEcom web storefront

Next.js 16 · React 19 · TypeScript. Styles come from `src/styles/tokens.css`, which mirrors `design/tokens.json` (Figma); a test fails if they drift.

Verified: `npm run lint`, `npm run typecheck`, `npm test` (42 tests) and `npm run build` all pass.

```bash
cp .env.example .env.local
npm install
npm run dev          # http://localhost:3000
npm test
npm run gen:api      # regenerate API types from contracts/openapi/auth.yaml
```

## 3D store and camera try-on

The landing page is a walk-through store (three.js, loaded only in the browser): drag to look, W A S D or the
arrow keys to walk, double-click the floor to walk there, click a mannequin for a quick view. The geometry
lives in `src/lib/store.ts` (tested); the scene is `src/components/store/StoreScene.ts`.

Camera try-on (`src/components/TryOn.tsx`) runs MediaPipe pose detection in the browser. The video never leaves
the device. Its runtime and model are served from `/mediapipe/`: `npm run dev` and `npm run build` run
`scripts/tryon-assets.mjs` first, which copies the WebAssembly from `node_modules` and downloads the 5.5 MB pose
model and the 250 KB selfie segmenter once. `public/mediapipe/` is not committed.

From a photo (even a passport-size close-up) or a frame captured from the camera, try-on builds a **Look Show**:
the shopper's head is cut out of the background and the garment is drawn full length below it on a lit stage
(`src/components/tryon/lookShow.ts`). When the shoulders are outside the photo, they are judged from the face
(`shouldersFromHead` in `src/lib/store.ts`).

## What is real and what is not yet

| Area | State |
| --- | --- |
| Home, product detail, sign-in pages, responsive desktop/mobile | Built |
| Product card hover crossfade, quick actions, wishlist toggle | Built (wishlist is local state until the Cart API) |
| Sign-in, sign-up | `POST /auth/login` and `/auth/register` on the gateway; field errors from the 422 problem+json shown inline; on success, goes to the home page |
| Account | `/account` shows the signed-in customer's profile from `GET /me` and edits preferred size and city (`/customers/me/profile`); calls refresh an expired access token once; sign out revokes the refresh token |
| Session | Tokens in `sessionStorage` (ends when the tab closes) until the httpOnly-cookie BFF in Phase 1b |
| Shop, search, departments | `/shop?department=&category=&q=` filters the sample catalog; departments other than Women are empty until Phase 2 |
| Bag, wishlist, footer pages | `/info/*` placeholders saying which phase delivers them |
| Catalog and stores | **Sample fixture data** in `src/lib/catalog.ts`, labelled in the footer, until the Catalog/Inventory APIs (Phase 2) |
| Add to bag | Validates size selection only; Cart API arrives in Phase 3 |
| Try-on and assistant buttons | UI entry points only; wired in Phases 4–5 |
