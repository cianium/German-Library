import {createHash} from 'node:crypto';
import {lstat,mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import path from 'node:path';

const root=path.resolve(import.meta.dirname,'..');
const files=[
  'server/native-auth-rehearsal.mjs','server/native-learner-auth.mjs',
  'server/native-learner-recovery.mjs','server/native-membership.mjs',
  'server/native-protected-readings.mjs','server/native-private-downloads.mjs',
  'server/native-content-access.mjs','server/native-reading-workflow.mjs','server/native-sessions.mjs',
  'server/native-signup-confirmation.mjs','server/native-vps-rehearsal.mjs',
  'tools/native-vps-rehearsal-qa.mjs','docs/NATIVE_REHEARSAL_PACKAGE_FA.md'
];
export async function buildNativeRehearsal(output){
  const destination=path.resolve(output);
  const migrationNames=(await readdir(path.join(root,'backend','native'))).filter(name=>/^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
  if(!migrationNames.length||migrationNames.some((name,index)=>Number(name.slice(0,4))!==index+1))throw Error('Missing or duplicated native migration number.');
  const payload=[...files,...migrationNames.map(name=>'backend/native/'+name)].sort();
  const inputs=[];
  for(const name of payload){
    const src=path.join(root,name);
    if(!(await lstat(src)).isFile())throw Error('Non-regular source file: '+name);
    inputs.push([name,await readFile(src)]);
  }
  const manifest={schemaVersion:1,profile:'native-rehearsal',productionReady:false,capabilities:[
    'learner-auth-fixture','membership-trial','protected-text','staff-workflow-fixture','private-download-fixture','embedded-database-restore'
  ],files:inputs.map(([name,data])=>({path:name,sha256:createHash('sha256').update(data).digest('hex')}))};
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
