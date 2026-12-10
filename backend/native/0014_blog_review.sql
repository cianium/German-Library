BEGIN;
CREATE TABLE lex_blog.review_requests (
  article_id uuid NOT NULL,
  revision integer NOT NULL,
  submitted_by uuid NOT NULL REFERENCES lex_identity.accounts(id),
  submitted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (article_id,revision),
  FOREIGN KEY (article_id,revision) REFERENCES lex_blog.revisions(article_id,revision)
);
CREATE TABLE lex_blog.review_audit (
  article_id uuid NOT NULL,
  revision integer NOT NULL,
  reviewer_id uuid NOT NULL REFERENCES lex_identity.accounts(id),
  approved_at timestamptz NOT NULL,
  visible_from timestamptz NOT NULL,
  PRIMARY KEY (article_id,revision),
  FOREIGN KEY (article_id,revision) REFERENCES lex_blog.publications(article_id,revision)
);
REVOKE ALL ON TABLE lex_blog.review_requests,lex_blog.review_audit FROM PUBLIC;
COMMIT;
