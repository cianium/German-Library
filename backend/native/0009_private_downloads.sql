BEGIN;
CREATE TABLE lex_catalog.downloads (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  reading_slug text NOT NULL REFERENCES lex_catalog.readings(slug),
  format text NOT NULL CHECK (format IN ('pdf','epub')),
  byte_size bigint NOT NULL CHECK (byte_size BETWEEN 1 AND 268435456)
);
CREATE INDEX ON lex_catalog.downloads (reading_slug);
REVOKE ALL ON TABLE lex_catalog.downloads FROM PUBLIC;
COMMIT;
