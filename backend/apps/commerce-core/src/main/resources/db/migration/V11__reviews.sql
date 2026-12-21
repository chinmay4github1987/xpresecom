-- Customer reviews: one per customer per product; posting again edits it.
-- author_name, author_city and verified_size are snapshots taken when the review is written.
CREATE TABLE reviews.reviews (
    id            UUID PRIMARY KEY,
    product_id    UUID          NOT NULL,
    user_id       UUID          NOT NULL,
    rating        INTEGER       NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment       VARCHAR(1000) NOT NULL,
    author_name   VARCHAR(80)   NOT NULL,
    author_city   VARCHAR(80),
    verified_size VARCHAR(8),
    created_at    TIMESTAMPTZ   NOT NULL,
    updated_at    TIMESTAMPTZ   NOT NULL,
    version       BIGINT        NOT NULL DEFAULT 0,
    UNIQUE (product_id, user_id)
);
CREATE INDEX reviews_by_product ON reviews.reviews (product_id, updated_at DESC);

-- The sample catalogue's ratings were placeholder numbers with no reviews behind them:
-- from now on a rating is only ever the average of real reviews.
UPDATE catalog.products SET rating_average = NULL, rating_count = 0;
