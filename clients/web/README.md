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
