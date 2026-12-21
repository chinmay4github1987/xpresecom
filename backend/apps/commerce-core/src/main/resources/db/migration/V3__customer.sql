-- One row per customer who has saved preferences. user_id is identity's user id; no cross-schema FK (module boundary).
CREATE TABLE customer.profiles (
    user_id        UUID PRIMARY KEY,
    preferred_size VARCHAR(4)  CHECK (preferred_size IN ('XS', 'S', 'M', 'L', 'XL', 'XXL')),
    city           VARCHAR(80),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    version        BIGINT      NOT NULL DEFAULT 0
);
