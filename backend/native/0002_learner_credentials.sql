BEGIN;
ALTER TABLE lex_identity.accounts
  ADD COLUMN verified_email text UNIQUE,
  ADD COLUMN password_digest text,
  ADD CONSTRAINT native_credentials_pair CHECK ((verified_email IS NULL) = (password_digest IS NULL)),
  ADD CONSTRAINT native_email_normalized CHECK (
    verified_email IS NULL OR (verified_email = lower(verified_email)
      AND octet_length(verified_email) BETWEEN 3 AND 254)
  );
CREATE OR REPLACE FUNCTION lex_identity.rotate_session_epoch() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.enabled IS DISTINCT FROM OLD.enabled
    OR NEW.password_digest IS DISTINCT FROM OLD.password_digest OR NEW.verified_email IS DISTINCT FROM OLD.verified_email THEN
    NEW.session_epoch := pg_catalog.gen_random_uuid();
  END IF;
  RETURN NEW;
END;
$$;
COMMIT;
