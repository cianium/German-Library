BEGIN;
CREATE TABLE lex_identity.password_recoveries (
  account_id uuid PRIMARY KEY REFERENCES lex_identity.accounts(id) ON DELETE CASCADE,
  account_epoch uuid NOT NULL,
  token_digest bytea NOT NULL UNIQUE CHECK (octet_length(token_digest) = 32),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL CHECK (
    expires_at > issued_at AND expires_at <= issued_at + interval '30 minutes'
  )
);
CREATE INDEX ON lex_identity.password_recoveries (expires_at);
REVOKE ALL ON TABLE lex_identity.password_recoveries FROM PUBLIC;
COMMIT;
