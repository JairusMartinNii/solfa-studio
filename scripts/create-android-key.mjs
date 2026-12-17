// Makes the permanent key that signs Android releases. Run once: npm.cmd run setup:android-key
// Android only installs an update signed with the same key, so losing this folder means users must uninstall first.
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
const folder=process.env.SOLFA_SIGNING_DIR||join(homedir(),'.solfa-studio-signing'),store=join(folder,'solfa-release.p12'),settings=join(folder,'signing.properties');
if(existsSync(store)||existsSync(settings))throw new Error(`A signing key already exists in ${folder}. It was left unchanged.`);
mkdirSync(folder,{recursive:true});
const password=randomBytes(24).toString('hex');
const keytool=process.env.JAVA_HOME?join(process.env.JAVA_HOME,'bin','keytool'):'keytool';
execFileSync(keytool,['-genkeypair','-keystore',store,'-storetype','PKCS12','-alias','solfa','-keyalg','RSA','-keysize','4096','-validity','10950','-dname','CN=Solfa Studio','-storepass:env','SOLFA_KEY_PASSWORD'],{env:{...process.env,SOLFA_KEY_PASSWORD:password},stdio:['ignore','ignore','inherit']});
writeFileSync(settings,`storeFile=solfa-release.p12\nstorePassword=${password}\nkeyAlias=solfa\nkeyPassword=${password}\n`);
console.log(`Signing key created in ${folder}. Back up the whole folder somewhere private, and never publish it.`);
