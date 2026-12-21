-- Phone numbers are verified with a one-time code before checkout.
ALTER TABLE identity.users ADD COLUMN phone_verified_at TIMESTAMPTZ;

-- One row per code sent. Only a hash of the code is kept; a row is spent by a correct guess or too many wrong ones.
CREATE TABLE identity.otp_challenges (
    id          UUID PRIMARY KEY,
    user_id     UUID        NOT NULL REFERENCES identity.users (id) ON DELETE CASCADE,
    purpose     VARCHAR(20) NOT NULL CHECK (purpose IN ('PHONE_VERIFY')),
    target      VARCHAR(16) NOT NULL,
    code_hash   VARCHAR(64) NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    attempts    INTEGER     NOT NULL DEFAULT 0,
    consumed_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX otp_challenges_user_created ON identity.otp_challenges (user_id, created_at DESC);
