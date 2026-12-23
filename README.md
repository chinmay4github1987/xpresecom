# XpresEcom

AI-first fashion marketplace: discover, try on virtually, find stock in nearby stores, and check out in one flow.

| Area | Link |
| --- | --- |
| System design | https://claude.ai/artifact/KEKD3zDGjX2r7ys4VQ8cTD |
| Figma layouts | https://www.figma.com/design/yrqiFgtI80xW3LD2eBqqTl |
| Design tokens | [`design/tokens.json`](design/tokens.json) (mirrors the Figma variables) |

## Status

| Part | State |
| --- | --- |
| `clients/web` (Next.js storefront, "5D" walk-through store) | Lint, typecheck and 104 tests pass; run locally against the backend |
| `backend` (Kotlin modular monolith) | Compiles; module tests pass; all migrations applied on Postgres 16 – see [backend/README.md](backend/README.md) |
| `clients/mobile` (Kotlin Multiplatform, Compose) | Android APK builds, shared tests pass; iOS needs a Mac with Xcode – see [clients/mobile/README.md](clients/mobile/README.md) |
| `contracts/openapi/auth.yaml` | Validated with openapi-spec-validator |
| `infrastructure/docker` | `docker compose config` validates |
| AI platform (Python) | Not started |

CI in `.github/workflows/ci.yml` runs all of the above on every push.

## Layout

```text
backend/        Kotlin + Spring Boot modular monolith (commerce-core) and API gateway
ai-platform/    Python FastAPI + LangGraph agents, recommendations, virtual try-on workers
clients/        Kotlin Multiplatform (shared-kmp, androidApp, iosApp) and Next.js web
contracts/      OpenAPI specs and event JSON schemas (source of truth for all clients)
infrastructure/ Docker Compose for local Postgres/PostGIS/pgvector, Redis, Kafka, MinIO
design/         Design tokens exported from Figma
docs/           HLD, ADRs
```

## Run local infrastructure

```bash
cp infrastructure/docker/.env.example infrastructure/docker/.env
docker compose -f infrastructure/docker/docker-compose.yml --env-file infrastructure/docker/.env up -d
```

Services: Postgres 16 with PostGIS and pgvector on `5432`, Redis on `6379`, Kafka (KRaft) on `9092`, MinIO on `9000` (console `9001`).

## Roadmap

1. Foundation – monorepo, Compose, Flyway, gateway, identity (register, login, JWT rotation)
2. Marketplace MVP – vendors, catalog, stores (PostGIS), inventory, listing and product UI
3. Commerce – search, cart, pricing, checkout saga, Razorpay sandbox, orders, delivery
4. AI shopping – embeddings, semantic search, LangGraph supervisor and tools
5. Virtual try-on – consent, capture, pose and segmentation, hosted try-on model
6. Production readiness – vendor/admin dashboards, load and security tests, Kubernetes
