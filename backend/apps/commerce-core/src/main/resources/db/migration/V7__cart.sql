-- The signed-in customer's bag. Prices are not stored: they are read live from the catalog.
CREATE TABLE cart.items (
    id         UUID PRIMARY KEY,
    user_id    UUID        NOT NULL,
    product_id UUID        NOT NULL,
    colour     VARCHAR(30) NOT NULL,
    size       VARCHAR(4)  NOT NULL,
    quantity   INTEGER     NOT NULL CHECK (quantity BETWEEN 1 AND 10),
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    UNIQUE (user_id, product_id, colour, size)
);
