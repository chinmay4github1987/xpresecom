-- Orders keep a snapshot of what was bought and at what price, independent of later catalog changes.
CREATE TABLE orders.orders (
    id                    UUID PRIMARY KEY,
    number                VARCHAR(20)  NOT NULL UNIQUE,
    user_id               UUID         NOT NULL,
    idempotency_key       VARCHAR(64)  NOT NULL,
    status                VARCHAR(20)  NOT NULL CHECK (status IN ('PENDING_PAYMENT', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
    payment_method        VARCHAR(10)  NOT NULL CHECK (payment_method IN ('COD', 'ONLINE')),
    payment_status        VARCHAR(20)  NOT NULL CHECK (payment_status IN ('PENDING', 'PAID', 'REFUND_PENDING', 'VOID')),
    subtotal              INTEGER      NOT NULL,
    mrp_total             INTEGER      NOT NULL,
    delivery_fee          INTEGER      NOT NULL,
    total                 INTEGER      NOT NULL,
    ship_name             VARCHAR(120) NOT NULL,
    ship_phone            VARCHAR(16)  NOT NULL,
    ship_line1            VARCHAR(200) NOT NULL,
    ship_line2            VARCHAR(200),
    ship_city             VARCHAR(80)  NOT NULL,
    ship_state            VARCHAR(60)  NOT NULL,
    ship_pincode          VARCHAR(6)   NOT NULL,
    razorpay_order_id     VARCHAR(40),
    razorpay_payment_id   VARCHAR(40),
    delivery_otp          VARCHAR(4),
    delivery_otp_attempts INTEGER      NOT NULL DEFAULT 0,
    placed_at             TIMESTAMPTZ  NOT NULL,
    updated_at            TIMESTAMPTZ  NOT NULL,
    version               BIGINT       NOT NULL DEFAULT 0,
    UNIQUE (user_id, idempotency_key)
);
CREATE INDEX orders_user_placed ON orders.orders (user_id, placed_at DESC);
CREATE INDEX orders_status ON orders.orders (status, placed_at);

CREATE TABLE orders.order_items (
    order_id   UUID         NOT NULL REFERENCES orders.orders (id) ON DELETE CASCADE,
    position   INTEGER      NOT NULL,
    product_id UUID         NOT NULL,
    brand      VARCHAR(80)  NOT NULL,
    name       VARCHAR(120) NOT NULL,
    colour     VARCHAR(30)  NOT NULL,
    size       VARCHAR(4)   NOT NULL,
    quantity   INTEGER      NOT NULL,
    unit_price INTEGER      NOT NULL,
    mrp        INTEGER      NOT NULL,
    image_url  VARCHAR(200),
    PRIMARY KEY (order_id, position)
);

-- The delivery timeline: one row per status change.
CREATE TABLE orders.order_events (
    order_id UUID        NOT NULL REFERENCES orders.orders (id) ON DELETE CASCADE,
    position INTEGER     NOT NULL,
    status   VARCHAR(20) NOT NULL,
    note     VARCHAR(200),
    at       TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (order_id, position)
);
