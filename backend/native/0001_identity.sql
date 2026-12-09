-- Standalone PostgreSQL only. Run as the owner of a new, dedicated database.
-- Do not apply to the legacy deployment or include in its migration list.
BEGIN;
CREATE SCHEMA lex_identity;
REVOKE ALL ON SCHEMA lex_identity FROM PUBLIC;
CREATE TABLE lex_identity.accounts (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  role text NOT NULL DEFAULT 'learner' CHECK (role IN ('learner', 'author', 'editor', 'admin')),
  enabled boolean NOT NULL DEFAULT true,
  session_epoch uuid NOT NULL DEFAULT pg_catalog.gen_random_uuid()
);
CREATE TABLE lex_identity.sessions (
  token_digest bytea PRIMARY KEY CHECK (octet_length(token_digest) = 32),
  account_id uuid NOT NULL REFERENCES lex_identity.accounts(id) ON DELETE CASCADE,
  account_epoch uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '12 hours')
);
CREATE INDEX ON lex_identity.sessions (account_id);
CREATE INDEX ON lex_identity.sessions (expires_at);

CREATE FUNCTION lex_identity.rotate_session_epoch() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.enabled IS DISTINCT FROM OLD.enabled THEN
    NEW.session_epoch := pg_catalog.gen_random_uuid();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER account_state_invalidates_sessions BEFORE UPDATE ON lex_identity.accounts
FOR EACH ROW EXECUTE FUNCTION lex_identity.rotate_session_epoch();
REVOKE ALL ON ALL TABLES IN SCHEMA lex_identity FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA lex_identity FROM PUBLIC;
COMMIT;
