import {nativeSessionDigest} from './native-sessions.mjs';

export const contentSessionDigest=request=>{
  const prefix='__Host-lexipfad_session=';
  const matches=(request.headers.get('cookie')||'').split(';').map(part=>part.trim()).filter(part=>part.startsWith(prefix));
  return nativeSessionDigest(matches.length===1 ? matches[0].slice(prefix.length):null);
};

// Fixed SQL fragment, never expanded from input. Both text and downloads use
// the same stored publication and visibility policy, with item as the row alias.
export const contentAccessSql=`item.publication='published'
 AND (item.visibility='public' OR EXISTS (
   SELECT 1 FROM lex_identity.sessions s
   JOIN lex_identity.accounts a ON a.id=s.account_id AND a.session_epoch=s.account_epoch
   LEFT JOIN lex_billing.access grants ON grants.account_id=a.id
   WHERE s.token_digest=$2::bytea AND s.expires_at>statement_timestamp()
     AND a.role='learner' AND a.enabled
     AND (item.visibility='free' OR (item.visibility='premium'
       AND greatest(grants.expires_at,grants.trial_expires_at)>statement_timestamp()))
 ))`;
