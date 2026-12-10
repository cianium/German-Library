const accountId = id => typeof id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
const guest = () => ({ tier:'guest', expiresAt:null, canStartTrial:false });

// Use only with an identity resolved from the server session. Visibility must
// come from the stored resource policy, never from a browser parameter.
export function nativeMembership(db) {
  async function status(id) {
    if (!accountId(id)) return guest();
    const { rows }=await db.query(
      `SELECT
         CASE WHEN g.expires_at>statement_timestamp() THEN 'paid'
              WHEN g.trial_expires_at>statement_timestamp() THEN 'trial'
              ELSE 'free' END AS tier,
         CASE WHEN g.expires_at>statement_timestamp() THEN g.expires_at
              WHEN g.trial_expires_at>statement_timestamp() THEN g.trial_expires_at END AS "expiresAt",
         g.account_id IS NULL AND a.verified_email IS NOT NULL AS "canStartTrial"
       FROM lex_identity.accounts a LEFT JOIN lex_billing.access g ON g.account_id=a.id
       WHERE a.id=$1 AND a.enabled AND a.role='learner'`,[id]);
    return rows[0]??guest();
  }
  return {
    status,
    async startTrial(id) {
      if (!accountId(id)) return {...guest(),started:false};
      const {rows}=await db.query(
        `INSERT INTO lex_billing.access(account_id,trial_started_at,trial_expires_at)
         SELECT id,statement_timestamp(),statement_timestamp()+interval '336 hours'
         FROM lex_identity.accounts
         WHERE id=$1 AND enabled AND role='learner' AND verified_email IS NOT NULL
         ON CONFLICT (account_id) DO NOTHING
         RETURNING account_id`,[id]);
      return {...await status(id),started:rows.length===1};
    },
    async canRead(id,visibility) {
      if(visibility==='public')return true;
      if(visibility!=='free'&&visibility!=='premium')return false;
      const {tier}=await status(id);
      return visibility==='free'?tier!=='guest':tier==='paid'||tier==='trial';
    }
  };
}
