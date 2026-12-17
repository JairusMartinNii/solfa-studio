// Refreshes the clean copy that is published on GitHub: npm.cmd run public-copy
// It takes the last commit's files, without this project's history or the private files below, and commits them
// in a separate folder beside this one. Nothing is uploaded.
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
// Someone else's arrangement (and an engraving of it), and large videos the app does not use.
const PRIVATE=['trombone-score.jpeg','rep2-staff.png','demo-video','Logo_and_typing_appear_fc4a43d3.mp4'];
const root=resolve(fileURLToPath(new URL('..',import.meta.url))),target=process.env.SOLFA_PUBLIC_COPY||join(dirname(root),'solfa-studio-public');
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',maxBuffer:1e9});
if(git(root,'status','--porcelain').trim())throw new Error('Commit your changes first, so the public copy matches a saved version.');
// Only ever clear a folder this script made.
const marker='solfa.publiccopy';
if(existsSync(target)&&readdirSync(target).length){
  let ours='';try{ours=existsSync(join(target,'.git'))?git(target,'config','--local',marker).trim():'';}catch{}
  if(ours!=='true')throw new Error(`${target} already exists and was not made by this script. It was left unchanged.`);
  for(const name of readdirSync(target))if(name!=='.git')rmSync(join(target,name),{recursive:true,force:true});
}else{mkdirSync(target,{recursive:true});git(target,'init','-b','main');git(target,'config','--local',marker,'true');}
const archive=execFileSync('git',['archive','--format=tar','HEAD','--','.',...PRIVATE.map(name=>`:(exclude)${name}`)],{cwd:root,maxBuffer:1e9});
execFileSync(join(process.env.SystemRoot||'C:\\Windows','System32','tar.exe'),['-xf','-'],{cwd:target,input:archive});
const isPrivate=file=>PRIVATE.some(name=>file===name||file.startsWith(`${name}/`));
const missing=git(root,'ls-files','-z').split('\0').filter(file=>file&&!isPrivate(file)&&!existsSync(join(target,file)));
if(missing.length)throw new Error(`Files missing from the public copy: ${missing.join(', ')}`);
const {version}=JSON.parse(readFileSync(join(target,'package.json'),'utf8'));
git(target,'add','-A');
if(git(target,'status','--porcelain').trim())git(target,'commit','-m',`Solfa Studio ${version}`);
const files=git(target,'ls-files').split('\n'),leaked=files.filter(isPrivate);
if(leaked.length)throw new Error(`Private files reached the public copy: ${leaked.join(', ')}`);
console.log(`Public copy of version ${version} is in ${target} (${files.length-1} files). Nothing was uploaded.`);
