import {createHash} from 'node:crypto';
import {lstat,mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {nativeMigrationManifest} from '../server/native-migration-preflight.mjs';

const root=path.resolve(import.meta.dirname,'..');
const files=[
  'server/native-book-intake.mjs','server/native-catalog.mjs','server/native-account-pages.mjs','server/native-auth-rehearsal.mjs','server/native-blog-public.mjs','server/native-blog-review.mjs','server/native-coach-allowance.mjs','server/native-learner-auth.mjs',
  'server/native-phone-http.mjs','server/native-learner-phone-auth.mjs','server/native-learner-recovery.mjs','server/native-membership.mjs',
  'server/native-protected-readings.mjs','server/native-private-downloads.mjs',
  'server/native-content-access.mjs','server/native-migration-preflight.mjs','server/native-reading-categories.mjs','server/native-reading-workflow.mjs','server/native-reading-transfer-plan.mjs','server/native-sessions.mjs',
  'server/native-signup-confirmation.mjs','server/native-staff-auth.mjs','server/native-vps-rehearsal.mjs',
  'tools/native-vps-rehearsal-qa.mjs','tools/native-learner-phone-otp-qa.mjs','tools/native-staff-browser-qa.mjs','tools/lib/native-test-database.mjs','tools/native-reading-transfer-qa.mjs','tools/native-blog-snapshots-qa.mjs','tools/native-coach-allowance-qa.mjs','tools/native-blog-review-qa.mjs',
  'tools/fixtures/native-staff.html','tools/fixtures/native-staff.css','tools/fixtures/native-staff.js',
  'docs/NATIVE_REHEARSAL_PACKAGE_FA.md'
];
export async function buildNativeRehearsal(output){
  const destination=path.resolve(output);
  const migrations=await nativeMigrationManifest();
  const payload=[...files,...migrations.map(({filename})=>'backend/native/'+filename)].sort();
  const inputs=[];
  for(const name of payload){
    const src=path.join(root,name);
    if(!(await lstat(src)).isFile())throw Error('Non-regular source file: '+name);
    inputs.push([name,await readFile(src)]);
  }
  const manifest={schemaVersion:1,profile:'native-rehearsal',productionReady:false,capabilities:[
    'learner-auth-fixture','learner-phone-otp-fixture','membership-trial','protected-text','coach-allowance-policy','separate-blog-snapshots','blog-exact-review','text-transfer-plan','staff-mfa-fixture','staff-workflow-fixture','private-download-fixture','embedded-database-restore'
  ],migrations,files:inputs.map(([name,data])=>({path:name,sha256:createHash('sha256').update(data).digest('hex')}))};
  // Refuse to overwrite any existing release, even an empty directory.
  await mkdir(destination);
  for(const [name,data] of inputs){
    const target=path.join(destination,name);
    await mkdir(path.dirname(target),{recursive:true});
    await writeFile(target,data,{flag:'wx'});
  }
  await writeFile(path.join(destination,'native-release.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  return manifest;
}

if(process.argv[1]&&path.resolve(process.argv[1])===path.join(import.meta.dirname,'build-native-rehearsal.mjs')){
  if(process.argv.length!==3)throw Error('Usage: node scripts/build-native-rehearsal.mjs <new-output-directory>');
  await buildNativeRehearsal(process.argv[2]);
  console.log('The native rehearsal package is built. It is not a production release.');
}
