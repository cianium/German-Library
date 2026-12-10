BEGIN;
CREATE TABLE lex_identity.staff_credentials (
  account_id uuid PRIMARY KEY REFERENCES lex_identity.accounts(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL CHECK (email=lower(email) AND octet_length(email) BETWEEN 3 AND 254),
  password_digest text NOT NULL,
  totp_ciphertext bytea NOT NULL CHECK (octet_length(totp_ciphertext)=48),
  last_counter bigint NOT NULL DEFAULT -1,
  budget_window bigint,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 6)
);
CREATE TABLE lex_identity.staff_login_budget (
  id integer PRIMARY KEY CHECK (id=1),
  budget_window bigint NOT NULL,
  attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 100)
);
ALTER TABLE lex_identity.sessions ADD COLUMN staff_mfa_at timestamptz,
  ADD CONSTRAINT native_staff_mfa_session CHECK (
    staff_mfa_at IS NULL OR (staff_mfa_at=created_at AND expires_at<=created_at+interval '2 hours')
  );
-- Any existing rehearsal-only staff sessions must authenticate again.
DELETE FROM lex_identity.sessions s USING lex_identity.accounts a WHERE s.account_id=a.id AND a.role='admin';
REVOKE ALL ON TABLE lex_identity.staff_credentials,lex_identity.staff_login_budget FROM PUBLIC;
COMMIT;
