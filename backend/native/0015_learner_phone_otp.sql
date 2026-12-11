BEGIN;
ALTER TABLE lex_identity.accounts
  ADD COLUMN verified_phone_key bytea UNIQUE CHECK (octet_length(verified_phone_key)=32),
  ADD COLUMN first_name text CHECK (char_length(first_name) BETWEEN 1 AND 40),
  ADD COLUMN last_name text CHECK (char_length(last_name) BETWEEN 1 AND 40),
  ADD CONSTRAINT native_phone_names_pair CHECK ((first_name IS NULL)=(last_name IS NULL));

CREATE TABLE lex_identity.phone_challenges (
  phone_key bytea PRIMARY KEY CHECK (octet_length(phone_key)=32),
  id uuid NOT NULL UNIQUE,
  code_digest bytea NOT NULL CHECK (octet_length(code_digest)=32),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  grant_digest bytea CHECK (octet_length(grant_digest)=32),
  consumed_at timestamptz,
  link_account_id uuid REFERENCES lex_identity.accounts(id) ON DELETE CASCADE,
  link_session_digest bytea,
  CONSTRAINT native_phone_link CHECK ((link_account_id IS NULL)=(link_session_digest IS NULL)),
  CONSTRAINT native_phone_link_digest CHECK (octet_length(link_session_digest)=32),
  CONSTRAINT native_phone_window CHECK (expires_at=issued_at+interval '5 minutes')
);
CREATE INDEX ON lex_identity.phone_challenges(expires_at);

CREATE TABLE lex_identity.phone_request_budgets (
  scope_key bytea NOT NULL CHECK (octet_length(scope_key)=32),
  window_at timestamptz NOT NULL,
  used smallint NOT NULL CHECK (used BETWEEN 1 AND 60),
  PRIMARY KEY(scope_key,window_at)
);
CREATE INDEX ON lex_identity.phone_request_budgets(window_at);

CREATE OR REPLACE FUNCTION lex_identity.rotate_session_epoch() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.enabled IS DISTINCT FROM OLD.enabled
    OR NEW.password_digest IS DISTINCT FROM OLD.password_digest OR NEW.verified_email IS DISTINCT FROM OLD.verified_email
    OR NEW.verified_phone_key IS DISTINCT FROM OLD.verified_phone_key THEN
    NEW.session_epoch := pg_catalog.gen_random_uuid();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON lex_identity.phone_challenges,lex_identity.phone_request_budgets FROM PUBLIC;
COMMIT;
