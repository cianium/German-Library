BEGIN;
CREATE TABLE lex_identity.signup_confirmations (
  email text PRIMARY KEY CHECK (email = lower(email) AND octet_length(email) BETWEEN 3 AND 254),
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (
    expires_at > issued_at AND expires_at <= issued_at + interval '30 minutes'
  )
);
CREATE INDEX ON lex_identity.signup_confirmations (expires_at);
REVOKE ALL ON TABLE lex_identity.signup_confirmations FROM PUBLIC;
COMMIT;
