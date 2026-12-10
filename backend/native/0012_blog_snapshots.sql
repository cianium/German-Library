BEGIN;
CREATE SCHEMA lex_blog;
REVOKE ALL ON SCHEMA lex_blog FROM PUBLIC;
CREATE TABLE lex_blog.articles (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES lex_identity.accounts(id),
  working_revision integer CHECK (working_revision>0),
  archived_at timestamptz
);
CREATE TABLE lex_blog.routes (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  article_id uuid NOT NULL REFERENCES lex_blog.articles(id),
  UNIQUE (article_id,slug)
);
CREATE TABLE lex_blog.revisions (
  article_id uuid NOT NULL REFERENCES lex_blog.articles(id),
  revision integer NOT NULL CHECK (revision>0),
  slug text NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  body_text text NOT NULL CHECK (octet_length(body_text) BETWEEN 1 AND 262144),
  locale text NOT NULL CHECK (locale IN ('de','fa','en')),
  category text NOT NULL CHECK (char_length(category) BETWEEN 1 AND 80),
  author_name text NOT NULL CHECK (char_length(author_name) BETWEEN 1 AND 100),
  visibility text NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','public','free','premium')),
  editorial_metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(editorial_metadata)='object'),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (article_id,revision),
  FOREIGN KEY (article_id,slug) REFERENCES lex_blog.routes(article_id,slug)
);
ALTER TABLE lex_blog.articles ADD FOREIGN KEY (id,working_revision)
  REFERENCES lex_blog.revisions(article_id,revision);
CREATE TABLE lex_blog.publications (
  article_id uuid NOT NULL,
  revision integer NOT NULL,
  reviewed_by uuid NOT NULL REFERENCES lex_identity.accounts(id),
  reviewed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  visible_from timestamptz NOT NULL CHECK (isfinite(visible_from)),
  cancelled_at timestamptz,
  PRIMARY KEY (article_id,revision),
  FOREIGN KEY (article_id,revision) REFERENCES lex_blog.revisions(article_id,revision)
);
CREATE INDEX ON lex_blog.publications (article_id,visible_from DESC,revision DESC) WHERE cancelled_at IS NULL;

CREATE FUNCTION lex_blog.reject_revision_change() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Article revisions are immutable; append another revision.' USING ERRCODE='55000';
END;
$$;
CREATE TRIGGER blog_revision_immutable BEFORE UPDATE OR DELETE ON lex_blog.revisions
  FOR EACH ROW EXECUTE FUNCTION lex_blog.reject_revision_change();
REVOKE ALL ON ALL TABLES IN SCHEMA lex_blog FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA lex_blog FROM PUBLIC;
COMMIT;
