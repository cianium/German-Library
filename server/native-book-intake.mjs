import {createHash,randomUUID} from 'node:crypto';
import {open,realpath,stat,unlink} from 'node:fs/promises';
import path from 'node:path';
import {contentSessionDigest} from './native-content-access.mjs';

export const bookUploadLimit=8*1024*1024;
const prefix='/api/native/admin/book-files/';
const target=/^([a-z0-9][a-z0-9-]{0,79})\/([1-9][0-9]{0,9})$/;
const actorSql=`SELECT a.id FROM lex_identity.sessions s
 JOIN lex_identity.accounts a ON a.id=s.account_id AND a.session_epoch=s.account_epoch
 WHERE s.token_digest=$1::bytea AND s.expires_at>statement_timestamp()
 AND s.staff_mfa_at IS NOT NULL AND a.enabled AND a.role='admin'`;
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:{
 'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff'
}});
const missing=()=>reply(404,{status:'not_found'});

// Fixtures only. Rehearsal authorization is checked before accepting bytes,
// then checked in the same SQL statement that registers and audits the file.
export async function nativeBookIntake(db,storageRoot,origin){
 const root=await realpath(storageRoot),meta=await stat(root);
 if(!meta.isDirectory()||(meta.mode&0o077)!==0||meta.uid!==process.getuid())throw Error('Expected private storage.');
 return async ({url,headers,method,receive})=>{
   const match=url.startsWith(prefix)?target.exec(url.slice(prefix.length)):null;
   if(!match||headers.origin!==origin||method!=='POST')return missing();
   const [,slug,revisionText]=match,revision=Number(revisionText);
   if(revision>2147483646)return reply(400,{status:'invalid'});
   const requestHeaders=new Headers();
   if(headers.cookie)requestHeaders.set('cookie',headers.cookie);
   const digest=contentSessionDigest({headers:requestHeaders});
   if(!digest)return missing();
   let file=null,registered=false,registrationStarted=false;
   try{
     if(!(await db.query(actorSql,[digest])).rows.length)return missing();
     if(!/^application\/pdf$/i.test(headers['content-type']||''))return reply(415,{status:'invalid_type'});
     if(Number(headers['content-length']||0)>bookUploadLimit)return reply(413,{status:'too_large'});
     const bytes=await receive(bookUploadLimit);
     if(!bytes)return reply(413,{status:'too_large'});
     if(!/^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\n|\r)/.test(bytes.subarray(0,12).toString('latin1'))||
       !/%%EOF[\t\r\n ]*$/.test(bytes.subarray(-128).toString('latin1')))return reply(422,{status:'invalid_pdf'});
     const id=randomUUID(),sum=createHash('sha256').update(bytes).digest();
     const destination=path.join(root,id);
     const handle=await open(destination,'wx',0o600);
     file=destination;
     try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
     const directory=await open(root,'r');
     try{await directory.sync();}finally{await directory.close();}
     registrationStarted=true;
     const {rows:[result]}=await db.query(
       `WITH actor AS (${actorSql}), changed AS (
          UPDATE lex_catalog.readings item SET revision=revision+1
          WHERE item.slug=$2 AND item.publication='draft' AND item.revision=$3
            AND EXISTS(SELECT 1 FROM actor)
            AND NOT EXISTS(SELECT 1 FROM lex_catalog.downloads WHERE reading_slug=$2 AND format='pdf')
          RETURNING item.slug,item.revision
        ), attachment AS (
          INSERT INTO lex_catalog.downloads (id,reading_slug,format,byte_size,registered_sha256)
          SELECT $4,slug,'pdf',$5,$6 FROM changed RETURNING id
        ), audit AS (
          INSERT INTO lex_catalog.reading_history(reading_slug,revision,operation,actor_id)
          SELECT changed.slug,changed.revision,'attach_pdf',actor.id FROM changed CROSS JOIN attachment CROSS JOIN actor
          RETURNING revision
        )
        SELECT EXISTS(SELECT 1 FROM actor) AS authorized,(SELECT revision FROM audit) AS revision`,
        [digest,slug,revision,id,bytes.length,sum]);
     registrationStarted=false;
     registered=Boolean(result?.revision);
     if(!result?.authorized)return missing();
     return registered?reply(201,{status:'attached',revision:result.revision}):reply(409,{status:'state_conflict'});
   }catch{
     return reply(503,{status:'temporarily_unavailable'});
   }finally{
     // If the connection ended during the SQL write, commit state may be
     // unknown: keep the unserved private file for later reconciliation.
     if(file&&!registered&&!registrationStarted)await unlink(file).catch(()=>{});
   }
 };
}
