CREATE TABLE platform.outbox_events (
    id           UUID PRIMARY KEY,
    topic        VARCHAR(120) NOT NULL,
    aggregate_id VARCHAR(64)  NOT NULL,
    event_type   VARCHAR(80)  NOT NULL,
    payload      JSONB        NOT NULL,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ,
    attempts     INT          NOT NULL DEFAULT 0
);

CREATE INDEX outbox_unpublished_idx ON platform.outbox_events (created_at) WHERE published_at IS NULL;
