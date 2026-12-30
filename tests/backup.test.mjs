import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {openStore} from '../server/store.mjs';
test('backup SQLite criptografado restaura com integridade, rejeita senha errada, corrupção e sobrescrita',t=>{
 const dir=mkdtempSync(resolve(tmpdir(),'gf-sec-backup-')),source=resolve(dir,'source.sqlite'),enc=resolve(dir,'backup.gfb'),dest=resolve(dir,'restore.sqlite');
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const s=openStore(source);s.run("INSERT INTO app_meta VALUES('mode','demo')");s.close();
 const run=(args,pw='senha-exclusiva-backup-mock-123')=>spawnSync(process.execPath,[resolve(import.meta.dirname,'../scripts/backup.mjs'),...args],{env:{...process.env,GF_BACKUP_PASSWORD:pw},encoding:'utf8'});
 let r=run(['backup',source,enc]);assert.equal(r.status,0,r.stderr);assert.ok(!readFileSync(enc).includes(Buffer.from('SQLite format 3')));
 assert.notEqual(run(['restore',enc,dest],'senha-incorreta-longa-mock').status,0);assert.equal(existsSync(dest),false);
 const bad=resolve(dir,'bad.gfb'),data=readFileSync(enc);data[data.length-1]^=1;writeFileSync(bad,data);assert.notEqual(run(['restore',bad,dest]).status,0);assert.equal(existsSync(dest),false);
 r=run(['restore',enc,dest]);assert.equal(r.status,0,r.stderr);const restored=openStore(dest);assert.equal(restored.get("SELECT value FROM app_meta WHERE name='mode'").value,'demo');restored.close();
 assert.notEqual(run(['restore',enc,dest]).status,0);
});
