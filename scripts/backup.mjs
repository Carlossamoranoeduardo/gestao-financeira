import {DatabaseSync,backup} from 'node:sqlite';
import {randomBytes,scryptSync,createCipheriv,createDecipheriv} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const [op,input,output]=process.argv.slice(2),secret=process.env.GF_BACKUP_PASSWORD;
if(!['backup','restore'].includes(op)||!input||!output||!secret||secret.length<16||resolve(input)===resolve(output))throw Error('Uso: node scripts/backup.mjs backup|restore ENTRADA SAIDA (GF_BACKUP_PASSWORD de 16+ caracteres no ambiente).');
try{await stat(output);throw Error('Destino já existe. Não será sobrescrito.')}catch(e){if(e.code!=='ENOENT')throw e}
const magic=Buffer.from('GF-BACKUP-1\n'),derive=salt=>scryptSync(secret,salt,32,{N:32768,maxmem:64*1024*1024});
const dir=await mkdtemp(join(tmpdir(),'gf-backup-')),snapshot=join(dir,'snapshot.sqlite');
function verify(file){
 const d=new DatabaseSync(file,{readOnly:true});
 try{const row=d.prepare('PRAGMA integrity_check').get();if(Object.values(row)[0]!=='ok'||!d.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='app_meta'").get())throw Error('Banco inválido.');}finally{d.close()}
}
try{
 if(op==='backup'){
  const db=new DatabaseSync(resolve(input),{readOnly:true});try{await backup(db,snapshot)}finally{db.close()}
  verify(snapshot);const salt=randomBytes(16),iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',derive(salt),iv);cipher.setAAD(magic);
  const data=Buffer.concat([cipher.update(await readFile(snapshot)),cipher.final()]);
  await writeFile(output,Buffer.concat([magic,salt,iv,cipher.getAuthTag(),data]),{mode:0o600,flag:'wx'});
 }else{
  const b=await readFile(input);if(!b.subarray(0,magic.length).equals(magic)||b.length<magic.length+45)throw Error('Formato de backup inválido.');
  const off=magic.length,salt=b.subarray(off,off+16),iv=b.subarray(off+16,off+28),tag=b.subarray(off+28,off+44);
  const decipher=createDecipheriv('aes-256-gcm',derive(salt),iv);decipher.setAAD(magic);decipher.setAuthTag(tag);
  const decoded=Buffer.concat([decipher.update(b.subarray(off+44)),decipher.final()]);
  await writeFile(snapshot,decoded,{flag:'wx',mode:0o600});verify(snapshot);
  await writeFile(output,decoded,{mode:0o600,flag:'wx'});
 }
 console.log(op==='backup'?'Backup criptografado criado e verificado.':'Restauração validada em novo arquivo. Não substitua um banco em uso.');
}finally{await rm(dir,{recursive:true,force:true})}
