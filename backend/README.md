# XpresEcom backend

Kotlin 2.2 · Spring Boot 4.0 · PostgreSQL 16 · Kafka · Spring Cloud Gateway.

> **Status: written, not yet compiled.** The session that wrote this code could not reach Maven Central,
> so dependency versions in `gradle/libs.versions.toml` and a few Boot 4 package names are unconfirmed.
> The first `gradle build` (locally or in CI) is the check. Fix whatever it reports before treating Phase 1 as done.

## Modules

| Module | What it holds |
| --- | --- |
| `platform` | Shared kernel: UUIDv7 ids, problem+json errors, transactional outbox + Kafka relay |
| `modules/identity` | Users, roles, register/login, RS256 access tokens, rotating refresh tokens with reuse detection |
| `apps/commerce-core` | The modular monolith: security config, Flyway migrations, actuator |
| `apps/api-gateway` | Spring Cloud Gateway: routing, CORS, Redis rate limiting (5 req/s on `/auth/**`) |

## Run locally

```bash
# 1. infrastructure (repo root)
docker compose -f infrastructure/docker/docker-compose.yml --env-file infrastructure/docker/.env up -d

# 2. one-off: create the Gradle wrapper (needs Gradle 8.14+ installed)
cd backend && gradle wrapper --gradle-version 8.14.3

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
