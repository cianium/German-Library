BEGIN;
CREATE SCHEMA lex_billing;
REVOKE ALL ON SCHEMA lex_billing FROM PUBLIC;

CREATE TABLE lex_billing.plans (
  code text PRIMARY KEY,
  months integer NOT NULL,
  price_irr bigint CHECK (price_irr BETWEEN 1 AND 1000000000000),
  CHECK ((code,months) IN (('monthly',1),('quarterly',3),('semiannual',6),('annual',12)))
);
INSERT INTO lex_billing.plans (code,months) VALUES
  ('monthly',1),('quarterly',3),('semiannual',6),('annual',12);

CREATE TABLE lex_billing.orders (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES lex_identity.accounts(id),
  plan_code text NOT NULL REFERENCES lex_billing.plans(code),
  months integer NOT NULL CHECK (months IN (1,3,6,12)),
  amount_irr bigint NOT NULL CHECK (amount_irr BETWEEN 1 AND 1000000000000),
  provider text NOT NULL CHECK (provider IN ('fixture','zarinpal')),
  authority text,
  receipt text,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  settled_at timestamptz,
  CONSTRAINT unique_checkout_authority UNIQUE (provider,authority),
  CONSTRAINT unique_settlement_receipt UNIQUE (provider,receipt),
  CHECK ((settled_at IS NULL) = (receipt IS NULL)),
  CHECK (receipt IS NULL OR authority IS NOT NULL)
);
CREATE INDEX ON lex_billing.orders (account_id,created_at);

CREATE TABLE lex_billing.access (
  account_id uuid PRIMARY KEY REFERENCES lex_identity.accounts(id),
  expires_at timestamptz NOT NULL
);
REVOKE ALL ON ALL TABLES IN SCHEMA lex_billing FROM PUBLIC;
COMMIT;
