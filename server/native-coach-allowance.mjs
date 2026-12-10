import {nativeSessionDigest} from './native-sessions.mjs';
const modes=new Set(['tutor','voice','word','phrase']);
const answers=new Set(['reserved','account_limit','platform_limit','membership_required','unavailable']);

// The optional provider must only be invoked after a reservation succeeds.
// This foundation is not mounted on legacy or native production routes.
export async function reserveNativeCoach(db,{token,mode,consent}={}){
  if(consent!==true)return 'consent_required';
  const digest=nativeSessionDigest(token);
  if(!digest)return 'membership_required';
  if(!modes.has(mode))return 'unavailable';
  try{
    const {rows:[row]}=await db.query('SELECT lex_billing.reserve_coach($1::bytea,$2) AS result',[digest,mode]);
    return answers.has(row?.result)?row.result:'unavailable';
  }catch{return 'unavailable';}
}
