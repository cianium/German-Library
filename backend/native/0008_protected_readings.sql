BEGIN;
CREATE SCHEMA lex_catalog;
REVOKE ALL ON SCHEMA lex_catalog FROM PUBLIC;
CREATE TABLE lex_catalog.readings (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  visibility text NOT NULL DEFAULT 'premium' CHECK (visibility IN ('public','free','premium')),
  publication text NOT NULL DEFAULT 'draft' CHECK (publication IN ('draft','published','archived')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  body text NOT NULL CHECK (octet_length(body) BETWEEN 1 AND 262144)
);
REVOKE ALL ON TABLE lex_catalog.readings FROM PUBLIC;
COMMIT;
