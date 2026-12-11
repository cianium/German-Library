BEGIN;
ALTER TABLE lex_catalog.readings ADD COLUMN category text NOT NULL DEFAULT 'uncategorized'
  CHECK (category IN ('uncategorized','textbook','graded-reader','story','reference'));
CREATE INDEX reading_category_shelf ON lex_catalog.readings (category,slug COLLATE "C")
  WHERE publication='published';
COMMIT;
