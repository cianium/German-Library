import {createHash} from 'node:crypto';
import {lstat,readFile,readdir} from 'node:fs/promises';
const expected=new Map([
  ['0001_identity.sql',['lex_identity','lex_identity.accounts','lex_identity.sessions']],
  ['0002_learner_credentials.sql',['lex_identity.accounts.verified_email','lex_identity.accounts.password_digest']],
  ['0003_signup_confirmation.sql',['lex_identity.signup_confirmations']],
  ['0004_signup_context.sql',['lex_identity.accounts.display_name','lex_identity.signup_confirmations.resume_key']],
  ['0005_password_recovery.sql',['lex_identity.password_recoveries']],
  ['0006_subscription_checkout.sql',['lex_billing','lex_billing.plans','lex_billing.orders','lex_billing.access']],
  ['0007_membership_trial.sql',['lex_billing.access.trial_started_at','lex_billing.access.trial_expires_at']],
  ['0008_protected_readings.sql',['lex_catalog','lex_catalog.readings']],
  ['0009_private_downloads.sql',['lex_catalog.downloads']],
  ['0010_reading_workflow.sql',['lex_catalog.readings.revision','lex_catalog.reading_history']],
  ['0011_staff_mfa.sql',['lex_identity.staff_credentials','lex_identity.staff_login_budget','lex_identity.sessions.staff_mfa_at']],
  ['0012_blog_snapshots.sql',['lex_blog','lex_blog.articles','lex_blog.routes','lex_blog.revisions','lex_blog.publications']],
  ['0013_coach_allowance.sql',['lex_billing.coach_limits','lex_billing.coach_account_usage','lex_billing.coach_platform_usage']],
  ['0014_blog_review.sql',['lex_blog.review_requests','lex_blog.review_audit']],
  ['0015_learner_phone_otp.sql',['lex_identity.accounts.verified_phone_key','lex_identity.accounts.first_name','lex_identity.accounts.last_name','lex_identity.phone_challenges','lex_identity.phone_request_budgets']],
  ['0016_book_intake.sql',['lex_catalog.downloads.registered_sha256']],
  ['0017_reading_categories.sql',['lex_catalog.readings.category']]
]);
const folder=new URL('../backend/native/',import.meta.url);

export async function nativeMigrationManifest(){
  const files=(await readdir(folder)).filter(name=>name.endsWith('.sql')).sort();
  if(files.length!==expected.size||files.some(name=>!expected.has(name)))throw Error('Native migration inventory changed; update preflight checks first.');
  return await Promise.all(files.map(async filename=>{
    const location=new URL(filename,folder);
    if(!(await lstat(location)).isFile())throw Error('Expected regular migration file: '+filename);
    return {filename,sha256:createHash('sha256').update(await readFile(location)).digest('hex')};
  }));
}

const result=(status,details={})=>({status,productionReady:false,...details});
const historyMismatch=()=>result('blocked',{reason:'migration_history_mismatch'});

// The caller supplies the recorded list from its trusted installation/restore
// log. Existing database structures alone cannot prove which SQL was applied.
// This function reads schema metadata only; it never begins a migration.
export async function nativeMigrationPreflight(db,recorded){
  try{
    const manifest=await nativeMigrationManifest();
    if(!Array.isArray(recorded)||recorded.length>manifest.length)return historyMismatch();
    for(let i=0;i<recorded.length;i++){
      if(recorded[i]?.filename!==manifest[i].filename||recorded[i]?.sha256!==manifest[i].sha256)return historyMismatch();
    }
    const {rows}=await db.query(
      `WITH ns AS (
          SELECT oid,nspname FROM pg_catalog.pg_namespace WHERE nspname IN ('lex_identity','lex_billing','lex_catalog','lex_blog')
        ), own AS (
          SELECT c.oid, ns.nspname||'.'||c.relname AS key FROM ns
            JOIN pg_catalog.pg_class c ON c.relnamespace=ns.oid WHERE c.relkind IN ('r','p')
        )
        SELECT nspname AS key FROM ns UNION ALL
        SELECT key FROM own UNION ALL
        SELECT own.key||'.'||a.attname AS key FROM own
          JOIN pg_catalog.pg_attribute a ON a.attrelid=own.oid WHERE a.attnum>0 AND NOT a.attisdropped`);
    const present=new Set(rows.map(row=>row.key));
    const mismatch=[];
    for(const [index,entry] of manifest.entries()){
      for(const object of expected.get(entry.filename)){
        if(present.has(object)!==(index<recorded.length))mismatch.push(object);
      }
    }
    if(mismatch.length)return result('blocked',{reason:'schema_history_disagree',objects:mismatch});
    return result(manifest.length===recorded.length?'schema_matches':'pending_migrations',{pending:manifest.slice(recorded.length)});
  }catch{
    return result('blocked',{reason:'preflight_unavailable'});
  }
}
