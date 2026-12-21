# ADR-001: Start as a modular monolith

- Status: accepted
- Date: 2026-12-21

## Decision

The commerce backend starts as one Spring Boot application, `commerce-core`, with one Gradle module and one PostgreSQL schema per domain (identity, customer, vendor, catalog, inventory, store, search, cart, pricing, order, payment, delivery, notification, review, analytics).

The AI platform (Python, FastAPI, LangGraph) and the virtual try-on GPU workers run as separate services from day one.

## Rules that keep extraction cheap

- A module talks to another only through that module's `api` package or its Kafka events.
- No foreign keys or joins across schemas; cross-module references are plain UUIDs.
- Every state change other modules care about is written to that module's outbox table in the same transaction.
- An ArchUnit test fails the build on any import of another module's internals.

## Why

Eighteen services on day one would mean eighteen pipelines, databases and on-call surfaces before any of their boundaries are proven. The rules above let a module move into its own service when its load or team ownership needs it.

## Extraction order (expected)

Search indexer, notifications and analytics first; then order + payment when checkout scale or audit scope needs it.
