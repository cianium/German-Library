BEGIN;
ALTER TABLE lex_billing.access
  ALTER COLUMN expires_at DROP NOT NULL,
  ADD COLUMN trial_started_at timestamptz,
  ADD COLUMN trial_expires_at timestamptz,
  ADD CONSTRAINT billing_trial_bounds CHECK (
    (trial_started_at IS NULL AND trial_expires_at IS NULL)
    OR (trial_started_at IS NOT NULL AND trial_expires_at IS NOT NULL
      AND trial_expires_at = trial_started_at + interval '336 hours')
  ),
  ADD CONSTRAINT billing_access_has_grant CHECK (expires_at IS NOT NULL OR trial_started_at IS NOT NULL);
COMMIT;
