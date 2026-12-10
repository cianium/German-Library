BEGIN;
CREATE TABLE lex_billing.coach_limits (
 mode text NOT NULL CHECK (mode IN ('tutor','voice','word','phrase')),
 tier text NOT NULL CHECK (tier IN ('trial','paid')),
 per_account integer NOT NULL CHECK (per_account BETWEEN 1 AND 100),
 platform_daily integer NOT NULL CHECK (platform_daily BETWEEN 1 AND 10000),
 PRIMARY KEY (mode,tier),
 CHECK (per_account<=platform_daily)
);
CREATE TABLE lex_billing.coach_account_usage (
 account_id uuid NOT NULL REFERENCES lex_identity.accounts(id) ON DELETE CASCADE,
 usage_day date NOT NULL,
 mode text NOT NULL CHECK (mode IN ('tutor','voice','word','phrase')),
 used integer NOT NULL CHECK (used>0),
 PRIMARY KEY (account_id,usage_day,mode)
);
CREATE TABLE lex_billing.coach_platform_usage (
 usage_day date NOT NULL,
 mode text NOT NULL CHECK (mode IN ('tutor','voice','word','phrase')),
 tier text NOT NULL CHECK (tier IN ('trial','paid')),
 used integer NOT NULL CHECK (used>0),
 PRIMARY KEY (usage_day,mode,tier)
);
REVOKE ALL ON TABLE lex_billing.coach_limits,lex_billing.coach_account_usage,lex_billing.coach_platform_usage FROM PUBLIC;

CREATE FUNCTION lex_billing.reserve_coach(p_digest bytea,p_mode text) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
 v_account uuid;
 v_tier text;
 v_personal integer;
 v_global integer;
 v_rows integer;
 v_now timestamptz:=statement_timestamp();
 v_day date:=(v_now AT TIME ZONE 'UTC')::date;
BEGIN
 IF p_digest IS NULL OR p_mode IS NULL OR p_mode NOT IN ('tutor','voice','word','phrase') THEN RETURN 'unavailable'; END IF;
 SELECT a.id,CASE WHEN access.expires_at>v_now THEN 'paid' ELSE 'trial' END
 INTO v_account,v_tier
 FROM lex_identity.sessions s
 JOIN lex_identity.accounts a ON a.id=s.account_id AND a.session_epoch=s.account_epoch
 JOIN lex_billing.access access ON access.account_id=a.id
 WHERE s.token_digest=p_digest AND s.expires_at>v_now AND a.enabled AND a.role='learner'
   AND greatest(access.expires_at,access.trial_expires_at)>v_now
 FOR SHARE OF s,a,access;
 IF NOT FOUND THEN RETURN 'membership_required'; END IF;

 SELECT per_account,platform_daily INTO v_personal,v_global
 FROM lex_billing.coach_limits WHERE mode=p_mode AND tier=v_tier FOR SHARE;
 IF NOT FOUND THEN RETURN 'unavailable'; END IF;
 BEGIN
   INSERT INTO lex_billing.coach_account_usage AS q(account_id,usage_day,mode,used)
   VALUES (v_account,v_day,p_mode,1)
   ON CONFLICT (account_id,usage_day,mode) DO UPDATE SET used=q.used+1 WHERE q.used<v_personal;
   GET DIAGNOSTICS v_rows=ROW_COUNT;
   IF v_rows=0 THEN RETURN 'account_limit'; END IF;
   INSERT INTO lex_billing.coach_platform_usage AS q(usage_day,mode,tier,used)
   VALUES (v_day,p_mode,v_tier,1)
   ON CONFLICT (usage_day,mode,tier) DO UPDATE SET used=q.used+1 WHERE q.used<v_global;
   GET DIAGNOSTICS v_rows=ROW_COUNT;
   IF v_rows=0 THEN
     -- Roll back the account reservation too when the cohort budget is exhausted.
     RAISE EXCEPTION 'No reservation' USING ERRCODE='LB001';
   END IF;
 EXCEPTION WHEN SQLSTATE 'LB001' THEN
   RETURN 'platform_limit';
 END;
 RETURN 'reserved';
END;
$$;
REVOKE ALL ON FUNCTION lex_billing.reserve_coach(bytea,text) FROM PUBLIC;
COMMIT;
