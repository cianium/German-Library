BEGIN;
ALTER TABLE lex_catalog.downloads ADD COLUMN registered_sha256 bytea
  CHECK (octet_length(registered_sha256)=32);
ALTER TABLE lex_catalog.reading_history DROP CONSTRAINT reading_history_operation_check;
ALTER TABLE lex_catalog.reading_history ADD CONSTRAINT reading_history_operation_check
  CHECK (operation IN ('draft','edit','attach_pdf','publish','archive'));
COMMIT;
