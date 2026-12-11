import {execFile,spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';

const require=createRequire(import.meta.url), run=promisify(execFile);
const loopback='127.0.0.1';
async function choosePort(){
  const listener=net.createServer();
  await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,loopback,resolve);});
  const port=listener.address().port;
  await new Promise(resolve=>listener.close(resolve));
  return port;
}

export async function nativeTestDatabase(){
  const bin=process.env.LEX_TEST_PG_BIN_DIR;
  if(!bin){
    if(process.env.LEX_TEST_PG_TOOLS_DIR||process.env.LEX_TEST_PG_MODULE)throw Error('Missing PostgreSQL test server binary path.');
    const {PGlite}=require(process.env.LEX_FIXTURE_PGLITE_MODULE||'@electric-sql/pglite');
    return {engine:'PGlite',open:async archive=>archive?new PGlite({loadDataDir:archive}):new PGlite('memory://'),
      backup:db=>db.dumpDataDir('gzip'),dispose:async()=>{}};
  }
  const tools=process.env.LEX_TEST_PG_TOOLS_DIR||bin,module=process.env.LEX_TEST_PG_MODULE;
  if(![bin,tools,module].every(value=>typeof value==='string'&&path.isAbsolute(value)))throw Error('Use absolute test-only PostgreSQL tool and driver paths.');
  const {Client,Pool}=require(module);
  const root=await mkdtemp(path.join(os.tmpdir(),'lexpg-'));
  const cleanup=new Set(),data=path.join(root,'data'),passFile=path.join(root,'pw'),dump=path.join(root,'fixture.dump');
  const user='lex_fixture_'+randomBytes(8).toString('hex'),password=randomBytes(24).toString('hex');
  const env={PATH:process.env.PATH||'/usr/bin:/bin',LANG:'C',TZ:'UTC',HOME:root,
    ...(process.env.LD_LIBRARY_PATH?{LD_LIBRARY_PATH:process.env.LD_LIBRARY_PATH}:{})};
  let postgres,exit;
  let closed=false;
  async function dispose(){
    if(closed)return;
    closed=true;
    await Promise.allSettled([...cleanup].map(close=>close()));
    if(postgres&&postgres.exitCode===null&&postgres.signalCode===null){
      postgres.kill('SIGINT');
      let stopped=await Promise.race([exit.then(()=>true),delay(3000, false,{ref:false})]);
      if(!stopped){postgres.kill('SIGKILL');await exit;}
    }
    await rm(root,{recursive:true,force:true});
  }
  try{
    await writeFile(passFile,password+'\n',{mode:0o600,flag:'wx'});
    const port=await choosePort();
    await run(path.join(bin,'initdb'),['-D',data,'-A','scram-sha-256','-U',user,'--pwfile='+passFile,'--no-locale','--encoding=UTF8'],{env,timeout:60000});
    await rm(passFile);
    postgres=spawn(path.join(bin,'postgres'),['-D',data,'-h',loopback,'-p',String(port),
      '-c','unix_socket_directories=','-c','ssl=off','-c','max_connections=14','-c','shared_buffers=16MB'],
      {env,stdio:['ignore','ignore','pipe']});
    let logs='',startFailed=false;
    postgres.stderr.on('data',chunk=>{logs=(logs+chunk).slice(-1800);});
    exit=new Promise(resolve=>{
      postgres.once('exit',resolve);postgres.once('error',()=>{startFailed=true;resolve();});
    });
    const connection=database=>({database,host:loopback,port,user,password,ssl:false,
      connectionTimeoutMillis:1000,statement_timeout:20000,query_timeout:25000});
    async function admin(fn){
      const db=new Client(connection('postgres'));
      db.on('error',()=>{});
      try{await db.connect();return await fn(db);}finally{await db.end().catch(()=>{});}
    }
    let engine;
    for(let i=0;i<80;i++){
      if(startFailed||postgres.exitCode!==null||postgres.signalCode!==null)break;
      try{
        engine=await admin(async db=>(await db.query('SHOW server_version')).rows[0].server_version);
        break;
      }catch{await delay(100);}
    }
    if(!engine)throw Error('Disposable PostgreSQL did not start: '+logs);
    if(!/^17\./.test(engine))throw Error('Release rehearsal expects PostgreSQL 17.');
    const pgArgs=database=>['--host='+loopback,'--port='+port,'--username='+user,'--dbname='+database,'--no-password'];
    const cli=(name,args)=>run(path.join(tools,name),args,{env:{...env,PGPASSWORD:password,PGCONNECT_TIMEOUT:'4'},timeout:60000});
    return {
      engine:'PostgreSQL '+engine,
      async open(archive){
        if(archive!==undefined&&archive!==dump)throw Error('Restore only this fixture archive.');
        const database=archive?'lexipfad_restored':'lexipfad_fixture';
        await admin(db=>db.query(archive?'CREATE DATABASE lexipfad_restored':'CREATE DATABASE lexipfad_fixture'));
        if(archive)await cli('pg_restore',[...pgArgs(database),'--exit-on-error','--single-transaction',archive]);
        const pool=new Pool({...connection(database),max:4});
        pool.on('error',()=>{});
        const query=(sql,args)=>pool.query(sql,args);
        const close=async()=>{if(cleanup.delete(close))await pool.end();};
        cleanup.add(close);
        return {query,exec:sql=>query(sql),close};
      },
      async backup(){
        await cli('pg_dump',[...pgArgs('lexipfad_fixture'),'--format=custom','--file='+dump]);
        return dump;
      },
      dispose
    };
  }catch(error){await dispose();throw error;}
}
