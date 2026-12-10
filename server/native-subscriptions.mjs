const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const isId = (id) => typeof id === 'string' && UUID.test(id);
const reference = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const planCodes = new Set(['monthly','quarterly','semiannual','annual']);

// Isolated checkout rehearsal. All IDs come from session-bound server routes;
// the test gateway has no network access and this module is not publicly mounted.
export function nativeSubscriptions(db, gateway) {
  if (!['fixture','zarinpal'].includes(gateway?.id) || typeof gateway.start !== 'function' || typeof gateway.verify !== 'function') {
    throw new TypeError('Expected an explicit supported gateway.');
  }
  async function getOrder(id) {
    return (await db.query(
      `SELECT id, amount_irr::text, authority, receipt, settled_at FROM lex_billing.orders
       WHERE id=$1 AND provider=$2`, [id,gateway.id])).rows[0];
  }
  return {
    async listPlans() {
      return (await db.query("SELECT code, months, price_irr::text FROM lex_billing.plans ORDER BY months")).rows;
    },
    async begin(accountId, planCode) {
      if (!isId(accountId) || !planCodes.has(planCode)) return null;
      const { rows } = await db.query(
        `INSERT INTO lex_billing.orders(account_id,plan_code,months,amount_irr,provider)
         SELECT a.id,p.code,p.months,p.price_irr,$3 FROM lex_identity.accounts a CROSS JOIN lex_billing.plans p
         WHERE a.id=$1 AND a.enabled AND a.role='learner' AND p.code=$2 AND p.price_irr IS NOT NULL
         RETURNING id, amount_irr::text`,[accountId,planCode,gateway.id]);
      if (!rows.length) return null;
      const order = rows[0], payment = await gateway.start({ orderId:order.id, amountIrr:order.amount_irr });
      if (!reference(payment?.authority)) return null;
      await db.query('UPDATE lex_billing.orders SET authority=$1 WHERE id=$2 AND authority IS NULL',
        [payment.authority,order.id]);
      return { id:order.id, authority:payment.authority, amountIrr:order.amount_irr, ...(payment.redirectUrl ? { redirectUrl:payment.redirectUrl } : {}) };
    },
    async reconcile(id, authority) {
      if (!isId(id) || !reference(authority)) return null;
      const order = await getOrder(id);
      if (!order || order.authority !== authority) return null;
      if (order.settled_at) return { status:'settled', repeated:true };
      const verified = await gateway.verify({ orderId:id, authority, amountIrr:order.amount_irr });
      if (verified?.status !== 'paid' || verified.authority !== authority
        || verified.amountIrr !== order.amount_irr || !reference(verified.receipt)) return null;
      try {
        const { rows } = await db.query(
          `WITH settled AS (
             UPDATE lex_billing.orders SET receipt=$1,settled_at=statement_timestamp()
             WHERE id=$2 AND provider=$3 AND authority=$4 AND amount_irr=$5::bigint AND settled_at IS NULL
             RETURNING account_id,months,settled_at
           )
           INSERT INTO lex_billing.access AS a (account_id,expires_at)
           SELECT account_id, ((settled_at AT TIME ZONE 'UTC') + make_interval(months => months)) AT TIME ZONE 'UTC'
           FROM settled
           ON CONFLICT (account_id) DO UPDATE SET expires_at =
             ((greatest(a.expires_at,a.trial_expires_at,(SELECT settled_at FROM settled)) AT TIME ZONE 'UTC')
              + make_interval(months => (SELECT months FROM settled))) AT TIME ZONE 'UTC'
           RETURNING expires_at`,[verified.receipt,id,gateway.id,authority,order.amount_irr]);
        if (rows.length) return { status:'settled', repeated:false };
        const latest = await getOrder(id);
        return latest?.receipt===verified.receipt ? { status:'settled', repeated:true } : null;
      } catch (error) {
        if (error?.code==='23505' && error.constraint==='unique_settlement_receipt') return null;
        throw error;
      }
    },
    async activeAccess(accountId) {
      if (!isId(accountId)) return null;
      const { rows } = await db.query(
        `SELECT s.expires_at FROM lex_billing.access s JOIN lex_identity.accounts a ON a.id=s.account_id
         WHERE a.id=$1 AND a.enabled AND s.expires_at>statement_timestamp()`,[accountId]);
      return rows[0] ?? null;
    }
  };
}
