import {createInstallments,split,today} from '../dist/model.mjs';
import {newid,now,hashPassword} from './store.mjs';
export class HttpError extends Error {constructor(status,message){super(message);this.status=status}}
export const fail=(status,message)=>{throw new HttpError(status,message)};
export const requireRole=(user,...roles)=>{if(!user||!roles.includes(user.role))fail(403,'Seu perfil não tem permissão para esta ação.')};
export const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function str(v,limit=255,required=false){if(typeof v!=='string'){if(required)fail(400,'Preencha os campos obrigatórios.');return ''}const s=v.trim();if((required&&!s)||s.length>limit)fail(400,'Campo obrigatório ou tamanho inválido.');return s}
export const validPassword=p=>typeof p==='string'&&p.length>=12&&p.length<=128;
export function authorizeContract(s,user,id){const c=s.get('SELECT * FROM contracts WHERE id=?',id);if(!c||(user.role!=='admin'&&user.personId!==c.seller&&user.personId!==c.buyer))fail(404,'Contrato não encontrado.');return c}
export function contractWriter(user,c){requireRole(user,'admin','seller');if(user.role==='seller'&&c.seller!==user.personId)fail(403,'Contrato não pertence ao vendedor.')}
export function paymentFor(s,user,id){const p=s.get('SELECT * FROM payments WHERE id=?',id);if(!p)fail(404,'Parcela não encontrada.');return {p,c:authorizeContract(s,user,p.contractId)}}
export function audit(s,user,action,entity){s.run('INSERT INTO audit VALUES(?,?,?,?,?)',newid('A'),typeof user==='string'?user:user.id,action,entity,now())}
export function notify(s,c,title,message,type){const users=s.all("SELECT id FROM users WHERE role='admin' OR personId IN (?,?)",c.seller,c.buyer);for(const u of users)s.run('INSERT INTO notices VALUES(?,?,?,?,?,0,?)',newid('N'),u.id,title,message,now(),type)}
export function registerPerson(s,user,d){
 requireRole(user,'admin');
 const type=str(d.type,10,true);if(!['buyer','seller'].includes(type))fail(400,'Perfil inválido.');
 const name=str(d.name,120,true),document=str(d.document,30,true),email=str(d.email,160,true).toLowerCase(),phone=str(d.phone,30),bank=str(d.bank,120),pix=str(d.pix,140),pixType=str(d.pixType,6),wallet=str(d.wallet,100);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'E-mail inválido.');
 if(!validPassword(d.password))fail(400,'A senha deve ter de 12 a 128 caracteres.');
 if(pix&&!['CPF','CNPJ','EMAIL','PHONE','EVP'].includes(pixType))fail(400,'Informe o tipo da chave Pix.');
 if(s.get('SELECT id FROM users WHERE email=?',email))fail(409,'E-mail já cadastrado.');
 const id=newid('P');
 return s.transaction(()=>{s.run('INSERT INTO people(id,type,name,document,email,phone,bank,pix,pixType,wallet,providerNotifications,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',id,type,name,document,email,phone,bank,pix,pixType,wallet,d.providerNotifications===true?1:0,now());
 s.run('INSERT INTO users VALUES(?,?,?,?,?,?)',newid('U'),email,hashPassword(d.password),type,id,now());audit(s,user,'person.created',id);return id})
}
export function newContract(s,user,d){
 requireRole(user,'admin','seller');const seller=user.role==='seller'?user.personId:str(d.seller,64,true),buyer=str(d.buyer,64,true);
 const sellerRecord=s.get("SELECT * FROM people WHERE id=? AND type='seller'",seller),buyerRecord=s.get("SELECT * FROM people WHERE id=? AND type='buyer'",buyer);
 if(!sellerRecord||!buyerRecord)fail(400,'Selecione comprador e vendedor cadastrados.');
 const total=Number(d.total),count=Number(d.count),first=str(d.first,10,true),object=str(d.object,180,true),terms=str(d.terms,3000);
 if(!Number.isSafeInteger(total)||total<100||total>10000000000||!Number.isInteger(count)||count<1||count>60||total<count||!validDate(first)||first<today())fail(400,'Valor, parcelas ou vencimento inválido.');
 const id=newid('CTR'),ps=createInstallments(id,total,count,first);
 return s.transaction(()=>{s.run('INSERT INTO contracts(id,seller,buyer,object,total,count,first,created,terms,sellerName,sellerDocument,buyerName,buyerDocument) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,seller,buyer,object,total,count,first,today(),terms,sellerRecord.name,sellerRecord.document,buyerRecord.name,buyerRecord.document);
 for(const p of ps)s.run('INSERT INTO payments(id,contractId,number,cents,due) VALUES(?,?,?,?,?)',p.id,id,p.number,p.cents,p.due);
 audit(s,user,'contract.created',id);const c=s.get('SELECT * FROM contracts WHERE id=?',id);notify(s,c,'Novo contrato','Contrato '+id+' criado com '+count+' parcelas.','contract');return id})
}
export function recordDemo(s,user,p,c,method){requireRole(user,'admin');if(!['Pix','Boleto'].includes(method))fail(400,'Método inválido.');return s.transaction(()=>{const live=s.get('SELECT * FROM payments WHERE id=?',p.id);if(live.paidAt)return false;const v=split(live.cents);s.run("UPDATE payments SET paidAt=?,method=?,providerStatus='RECEIVED',netCents=?,sellerCents=?,managementCents=?,splitStatus='DEMO_SETTLED' WHERE id=?",today(),method,p.cents,v.seller,v.management,p.id);notify(s,c,'Pagamento confirmado (simulação)','Parcela '+p.number+'/'+c.count+' paga via '+method+'.','payment');audit(s,user,'payment.demo',p.id);return true})}
export function safeState(s,user,mode){
 const admin=user.role==='admin';const contracts=admin?s.all('SELECT * FROM contracts ORDER BY created DESC,id'):s.all('SELECT * FROM contracts WHERE seller=? OR buyer=? ORDER BY created DESC,id',user.personId,user.personId);
 const payments=admin?s.all('SELECT * FROM payments ORDER BY due,number'):s.all('SELECT p.* FROM payments p JOIN contracts c ON p.contractId=c.id WHERE c.seller=? OR c.buyer=? ORDER BY due,p.number',user.personId,user.personId);
 const ids=new Set(contracts.flatMap(c=>[c.seller,c.buyer]));if(user.personId)ids.add(user.personId);
 const people=s.all('SELECT * FROM people ORDER BY name').filter(p=>admin||ids.has(p.id)||(user.role==='seller'&&p.type==='buyer')).map(p=>admin?p:{id:p.id,type:p.type,name:p.name,document:p.id===user.personId?p.document:'',email:p.id===user.personId?p.email:'',bank:p.id===user.personId?p.bank:'',pix:p.id===user.personId?p.pix:'',pixType:p.id===user.personId?p.pixType:''});
 const clean=payments.map(({payoutDestination,...p})=>user.role==='buyer'?{...p,sellerCents:undefined,managementCents:undefined,payoutStatus:undefined,payoutId:undefined,payoutCents:undefined}:p);
 return {me:{id:user.id,email:user.email,role:user.role,personId:user.personId},mode,people,contracts,payments:clean,notifications:s.all('SELECT id,title,message,substr(date,1,10) date,read,type FROM notices WHERE userId=? ORDER BY date DESC',user.id)};
}
