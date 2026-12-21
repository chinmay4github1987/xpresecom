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
| `modules/assistant` | Ask Xpres: `POST /assistant/chat` sends the conversation and the live catalog to Claude (`claude-opus-5-5` by default, `ASSISTANT_MODEL` to change) and returns a reply plus recommended products. Needs `ANTHROPIC_API_KEY` on commerce-core; without it the endpoint answers 503 |
| `apps/commerce-core` | The modular monolith: security config, Flyway migrations, actuator |
| `apps/api-gateway` | Spring Cloud Gateway: routing, CORS, Redis rate limiting (5 req/s on `/auth/**`) |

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
