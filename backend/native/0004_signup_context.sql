BEGIN;
ALTER TABLE lex_identity.accounts
  ADD COLUMN display_name text CHECK (
    display_name IS NULL OR char_length(display_name) BETWEEN 1 AND 80
  );
ALTER TABLE lex_identity.signup_confirmations
  ADD COLUMN resume_key text NOT NULL DEFAULT 'profile'
    CHECK (resume_key IN ('profile', 'author-request'));
COMMIT;
