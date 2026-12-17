// Builds everything one GitHub release needs into dist-release/<version>/: npm.cmd run release
import {execFileSync} from 'node:child_process';
import {copyFileSync,mkdirSync,readFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {REPO} from '../public/updates.js';
const root=resolve(fileURLToPath(new URL('..',import.meta.url))),{version}=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
const out=join(root,'dist-release',version),run=command=>execFileSync('cmd.exe',['/d','/s','/c',command],{cwd:root,stdio:'inherit'});
run('npm test');
run('.\\android\\gradlew.bat -p android :app:assembleRelease');
run('node scripts/build-desktop.mjs');
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
copyFileSync(join(root,'android','app','build','outputs','apk','release','app-release.apk'),join(out,`Solfa-Studio-${version}.apk`));
for(const name of [`Solfa-Studio-Setup-${version}.exe`,`Solfa-Studio-Setup-${version}.exe.blockmap`,'latest.yml'])copyFileSync(join(root,'dist-desktop',name),join(out,name));
console.log(`\nRelease files are in ${out}\nOn https://github.com/${REPO}/releases/new use the tag v${version} and attach all four files.`);
