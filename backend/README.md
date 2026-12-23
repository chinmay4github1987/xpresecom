# XpresEcom backend

Kotlin 2.2 · Spring Boot 4.0 · PostgreSQL 16 · Kafka · Spring Cloud Gateway.

> **Status: written, not yet compiled.** The session that wrote this code could not reach Maven Central,
> so dependency versions in `gradle/libs.versions.toml` and a few Boot 4 package names are unconfirmed.
> The first `gradle build` (locally or in CI) is the check. Fix whatever it reports before treating Phase 1 as done.

## Modules

| Module | What it holds |
| --- | --- |
| `platform` | Shared kernel: UUIDv7 ids, problem+json errors, transactional outbox + Kafka relay |
| `modules/identity` | Users, roles, register/login, RS256 access tokens, rotating refresh tokens with reuse detection, `GET /me` |
| `modules/customer` | Customer shopping preferences (preferred size, city): `GET`/`PUT /customers/me/profile`, table `customer.profiles` |
| `modules/catalog` | Products: public `GET /products?department&category&q`, `GET /products/{id}`, `GET /products/{id}/images/{imageId}`; vendors (`VENDOR_STAFF`, from sign-up with `accountType: VENDOR`) use `GET`/`POST /vendors/me/products` and `POST /vendors/me/products/{id}/images` (multipart `images`, up to 5 per product, JPEG/PNG/WebP checked by content, 2 MB each). Photos are stored in `catalog.product_images` for now; move them to object storage before production |
| `modules/cart` | The signed-in customer's bag: `GET /cart`, `POST /cart/items`, `PATCH`/`DELETE /cart/items/{id}`. Priced live from the catalog; delivery is free from ₹999, else ₹79 (`DeliveryPricing`) |
| `modules/order` | Checkout and delivery. `POST /orders` (needs a verified phone; server-side pricing; `expectedTotal` must match; idempotency key per checkout), `GET /orders`, `GET /orders/{id}`, `POST /orders/{id}/payment` (Razorpay signature check), `POST /orders/{id}/cancel` (until shipped). Operations (`ADMIN`): `GET /admin/orders`, `POST /admin/orders/{id}/status` (CONFIRMED → PACKED → SHIPPED → OUT_FOR_DELIVERY), `POST /admin/orders/{id}/deliver` with the customer's 4-digit code, `POST /admin/orders/{id}/delivery-otp` to reissue it. Events on topic `orders.order` |
| `modules/assistant` | Ask Xpres: `POST /assistant/chat` sends the conversation and the live catalog to Claude (`claude-opus-5-5` by default, `ASSISTANT_MODEL` to change) and returns a reply plus recommended products. Needs `ANTHROPIC_API_KEY` on commerce-core; without it the endpoint answers 503 |
| `apps/commerce-core` | The modular monolith: security config, Flyway migrations, actuator |
| `apps/api-gateway` | Spring Cloud Gateway: routing, CORS, Redis rate limiting (5 req/s on `/auth/**`) |


### Payments, OTP and operations staff (local setup)

- **Phone OTP** (`POST /me/phone/otp`, `POST /me/phone/verify`): 6-digit codes, hashed, 10-minute expiry, one per 30 s and five per hour, five wrong tries spend a code. In dev mode `LoggingOtpSender` writes codes to the commerce-core log (`OTP for +91…: 123456`). Replace it with an SMS `OtpSender` bean (MSG91, Twilio…) before real customers use it.
- **Razorpay**: set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to *test-mode* keys (`rzp_test_…`) from the Razorpay dashboard to enable "Pay online"; without them checkout offers cash on delivery only. Test cards and UPI IDs are in Razorpay's docs. Refunds for cancelled prepaid orders are marked `REFUND_PENDING` and not yet sent to Razorpay; a payment webhook is also still to do.
- **Operations staff**: `XPRESECOM_ADMIN_EMAILS=ops@example.com,...` gives those accounts the `ADMIN` role when they register or sign in. They use the web app's `/ops` deliveries console.

### Sample catalogue and its images

Migrations V4 and V9 seed 16 sample products: women's, men's and kids' clothing and footwear, all with
invented brand names (V12 renames four that V4 had given real brands' names). Their photos live in
`apps/commerce-core/src/main/resources/seed/product-images` (listed in its `manifest.txt`): one
photorealistic studio shot per colour, generated with an image model (Figma AI, `gpt-image-2.5-flare`;
originals in the Figma file "XpresEcom – product photography"), not photos of any brand's product.
`backend/tools/prepare_seed_photos.py SRC_DIR` keys out the plain studio backdrop and frames each one so the
web app's 3D store and camera try-on can put it on a body (shoulders at 18% height across 27% width;
footwear soles at 70%). V10 attaches them on a new database; V12 replaces the earlier drawn illustrations
on an existing one, with new image ids (image URLs are cached as immutable) and order lines repointed.
V13 and V14 add five pieces of Indian occasion wear (products 17 to 21). Their photos, AI-made in Canva, show a model
instead of the garment alone, so they are not marked ready for try-on and stay off the 3D store's mannequins and out of
the manifest.
Vendors' own products use the photos vendors upload. The old illustration generator,
`backend/tools/generate_seed_images.py`, is kept for offline regeneration.

## Run locally

```bash
# 1. infrastructure (repo root)
docker compose -f infrastructure/docker/docker-compose.yml --env-file infrastructure/docker/.env up -d

# 2. needs JDK 21; ./gradlew downloads Gradle 8.14.3 on first use
cd backend

# 3. build and test (integration tests start their own Postgres and Kafka containers)
./gradlew build

# 4. run
./gradlew :apps:commerce-core:bootRun   # :8081
./gradlew :apps:api-gateway:bootRun     # :8080, routes /api/v1/** to commerce-core
```

Without `XPRESECOM_JWT_PRIVATE_KEY`, commerce-core signs tokens with a key generated at startup (dev only). Generate a real one with:

```bash
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 | openssl pkcs8 -topk8 -nocrypt -outform DER | base64 -w0
```

## Try it

```bash
curl -s -X POST localhost:8080/api/v1/auth/register -H 'content-type: application/json' \
  -d '{"email":"asha@example.in","password":"correct-horse-battery","fullName":"Asha"}'
```
