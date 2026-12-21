-- Product photos, stored in the database for now (no object store in local dev). The bytes are read
-- only when an image is served; listings read just id and position.
CREATE TABLE catalog.product_images (
    id           UUID PRIMARY KEY,
    product_id   UUID        NOT NULL REFERENCES catalog.products (id) ON DELETE CASCADE,
    position     INTEGER     NOT NULL,
    content_type VARCHAR(20) NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
    data         BYTEA       NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (product_id, position)
);
