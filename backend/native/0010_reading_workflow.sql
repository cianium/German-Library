BEGIN;
ALTER TABLE lex_catalog.readings ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision>0);
CREATE TABLE lex_catalog.reading_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reading_slug text NOT NULL REFERENCES lex_catalog.readings(slug),
  revision integer NOT NULL CHECK (revision>0),
  operation text NOT NULL CHECK (operation IN ('draft','edit','publish','archive')),
  actor_id uuid NOT NULL REFERENCES lex_identity.accounts(id),
  occurred_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  UNIQUE (reading_slug,revision)
);
REVOKE ALL ON TABLE lex_catalog.reading_history FROM PUBLIC;
COMMIT;
