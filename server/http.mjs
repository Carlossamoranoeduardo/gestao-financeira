import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {openStore,newid,now,hashPassword,verifyPassword,randomToken,digest,equalSecret} from './store.mjs';
import {HttpError,fail,requireRole,registerPerson,newContract,authorizeContract,contractWriter,paymentFor,recordDemo,safeState,validPassword,audit,notify,str} from './domain.mjs';
import {BillingService} from './service.mjs';
import {today,addMonths} from '../dist/model.mjs';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
const COOKIE='gf_session',SESSION_TTL=8*60*60*1000;
const dummyHash=hashPassword('dummyPassword!2026');
function limited(loginLimits,key,max=8){const now=Date.now();if(loginLimits.size>5000)for(const [k,v] of loginLimits)if(v.end<now)loginLimits.delete(k);let x=loginLimits.get(key);if(!x||x.end<now){x={count:0,end:now+15*60*1000};loginLimits.set(key,x)}if(++x.count>max)fail(429,'Muitas tentativas. Aguarde 15 minutos.');}
function cookies(req){return Object.fromEntries(String(req.headers.cookie||'').split(';').map(x=>x.trim().split('=')).filter(a=>a.length===2))}
async function body(req){if(!String(req.headers['content-type']||'').startsWith('application/json'))fail(415,'Envie JSON.');let n=0,parts=[];for await(const b of req){n+=b.length;if(n>256*1024)fail(413,'Requisição muito grande.');parts.push(b)}try{const x=JSON.parse(Buffer.concat(parts).toString('utf8'));if(!x||Array.isArray(x)||typeof x!=='object')throw Error();return x}catch{fail(400,'JSON inválido.')}}
function security(res){res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'")}
function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value))}
function sessionCookie(token,secure,max=SESSION_TTL/1000){return COOKIE+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+Math.floor(max)+(secure?'; Secure':'')}
export function createApp(cfg){
 if(!['demo','sandbox','production'].includes(cfg.mode))throw Error('APP_MODE inválido.');
 if(cfg.mode==='production'&&(!cfg.realCharges||!['single','split'].includes(cfg.billingProfile)||(cfg.autoPayout&&(!cfg.productionPayout||cfg.billingProfile!=='split'||!cfg.secure))||cfg.seedDemo||!cfg.webhookToken||cfg.webhookToken.length<32))throw Error('Configuração de produção não autorizada ou incompleta.');
 const s=openStore(cfg.dbPath),g=new BillingService(s,cfg),root=resolve(cfg.staticDir),secure=cfg.secure===true,loginLimits=new Map();
 const existingMode=s.get("SELECT value FROM app_meta WHERE name='mode'");if(existingMode&&existingMode.value!==cfg.mode){s.close();throw Error('O banco pertence a outro ambiente. Configure DB_PATH separado.')}
 s.run("INSERT OR IGNORE INTO app_meta(name,value) VALUES('mode',?)",cfg.mode);
 if(cfg.mode==='production'){
  const previous=s.get("SELECT value FROM app_meta WHERE name='billingProfile'");
  if(previous&&previous.value!==cfg.billingProfile){s.close();throw Error('Perfil de cobrança diferente: use banco de dados separado.')}
  s.run("INSERT OR IGNORE INTO app_meta(name,value) VALUES('billingProfile',?)",cfg.billingProfile);
 }
 const isNew=!s.get("SELECT id FROM users WHERE role='admin'");
 if(isNew){
  if(!validPassword(cfg.adminPassword)||!cfg.adminEmail)throw Error('Configure ADMIN_EMAIL e ADMIN_PASSWORD (12 caracteres no mínimo) no ambiente.');
  s.run('INSERT INTO users VALUES(?,?,?,?,?,?)',newid('U'),cfg.adminEmail.toLowerCase(),hashPassword(cfg.adminPassword),'admin',null,now());
  if(cfg.seedDemo&&cfg.mode==='demo'){
   const admin=s.get("SELECT * FROM users WHERE role='admin'");
   const seller=registerPerson(s,admin,{type:'seller',name:'Vendedor Demonstração',document:'TESTE-VENDEDOR',email:'vendedor@demo.local',password:'Demo!Finance2026',bank:'Banco de testes',pix:'demo-vendedor',pixType:'EVP',wallet:'wallet-demo'});
   const buyer=registerPerson(s,admin,{type:'buyer',name:'Comprador Demonstração',document:'TESTE-COMPRADOR',email:'comprador@demo.local',password:'Demo!Finance2026'});
   newContract(s,admin,{seller,buyer,object:'Venda de equipamento (exemplo)',total:3000000,count:30,first:addMonths(today(),1),terms:'Modelo de teste. Pagamento mensal conforme calendário.'})
  }
 }
 function auth(req){const raw=cookies(req)[COOKIE];if(!raw||!/^[a-f0-9]{64}$/.test(raw))fail(401,'Entre na plataforma.');const user=s.get('SELECT u.* FROM sessions t JOIN users u ON u.id=t.userId WHERE t.token=? AND t.expires>?',digest(raw),Date.now());if(!user)fail(401,'Sessão expirada.');return user}
 function csrf(req){if(req.headers['x-app-request']!=='1')fail(403,'Origem da requisição inválida.');const origin=req.headers.origin;if(origin){const expected=cfg.publicOrigin||('http://'+req.headers.host);if(origin!==expected)fail(403,'Origem da requisição inválida.')}}
 const server=http.createServer({requestTimeout:30000,headersTimeout:15000,maxHeaderSize:16384},async(req,res)=>{
  security(res);
  const host=String(req.headers.host||'');
  if(cfg.publicOrigin?host!==new URL(cfg.publicOrigin).host:!(/^(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?$/i.test(host))){
    return json(res,403,{error:'Host não autorizado.'});
  }
try{const u=new URL(req.url,'http://localhost'),path=u.pathname,method=req.method;
   if(path==='/api/health'&&method==='GET')return json(res,200,{ok:true,mode:cfg.mode,version:'4.0.0-rc.1'});
   if(path==='/api/webhooks/asaas'&&method==='POST'){if(!equalSecret(req.headers['asaas-access-token'],cfg.webhookToken))fail(401,'Webhook não autenticado.');return json(res,200,g.queueWebhook(await body(req)))}
   if(path.startsWith('/api/')){
    if(method!=='GET')csrf(req);
    if(path==='/api/login'&&method==='POST'){
     const d=await body(req),email=str(d.email,160,true).toLowerCase(),password=typeof d.password==='string'&&d.password.length<=128?d.password:'',key=req.socket.remoteAddress+':'+email;limited(loginLimits,key);limited(loginLimits,req.socket.remoteAddress+':global',60);
     const user=s.get('SELECT * FROM users WHERE email=?',email);
     if(!verifyPassword(password,user?.password||dummyHash)||!user)fail(401,'E-mail ou senha incorretos.');
     loginLimits.delete(key);const t=randomToken();s.run('DELETE FROM sessions WHERE expires<?',Date.now());s.run('INSERT INTO sessions VALUES(?,?,?)',digest(t),user.id,Date.now()+SESSION_TTL);res.setHeader('Set-Cookie',sessionCookie(t,secure));return json(res,200,{ok:true})
    }
    const user=auth(req);
    if(path==='/api/logout'&&method==='POST'){s.run('DELETE FROM sessions WHERE token=?',digest(cookies(req)[COOKIE]));res.setHeader('Set-Cookie',sessionCookie('',secure,0));return json(res,200,{ok:true})}
    if(path==='/api/state'&&method==='GET')return json(res,200,{...safeState(s,user,cfg.mode),billingProfile:cfg.billingProfile||'split',productionPayout:cfg.productionPayout===true});
    if(path==='/api/privacy'&&method==='GET'){
     const rows=user.role==='admin'?s.all('SELECT r.*,u.email AS requester FROM privacy_requests r JOIN users u ON u.id=r.userId ORDER BY r.created DESC LIMIT 500'):s.all('SELECT id,kind,details,created,status,response,resolvedAt FROM privacy_requests WHERE userId=? ORDER BY created DESC',user.id);
     return json(res,200,{controller:cfg.controllerName||'Controlador a ser identificado pelo operador',contact:cfg.privacyContact||'Consulte o gestor responsável',requests:rows});
    }
    if(path==='/api/privacy'&&method==='POST'){
     const d=await body(req),kind=str(d.kind,30,true),details=str(d.details,1500,true);
     if(!['access','correction','deletion','portability','other'].includes(kind))fail(400,'Tipo de solicitação inválido.');
     const open=s.get("SELECT count(*) AS n FROM privacy_requests WHERE userId=? AND status='OPEN'",user.id);if(open.n>=10)fail(429,'Aguarde a análise das solicitações abertas.');
     const id=newid('PRV');s.run('INSERT INTO privacy_requests(id,userId,kind,details,created) VALUES(?,?,?,?,?)',id,user.id,kind,details,now());audit(s,user,'privacy.requested',id);return json(res,201,{id});
    }
    if(path==='/api/privacy/export'&&method==='GET'){
     if(user.role==='admin')fail(403,'Exportação individual disponível nos perfis de comprador e vendedor; gestor deve utilizar procedimento de atendimento e revisão.');
     const person=s.get('SELECT * FROM people WHERE id=?',user.personId);
     const c=s.all('SELECT id,object,total,count,first,created,terms,sellerAcceptedAt,buyerAcceptedAt FROM contracts WHERE seller=? OR buyer=?',user.personId,user.personId);
     const ps=s.all('SELECT p.id,p.contractId,p.number,p.cents,p.due,p.paidAt,p.method,p.providerStatus FROM payments p JOIN contracts c ON c.id=p.contractId WHERE c.seller=? OR c.buyer=?',user.personId,user.personId);
     audit(s,user,'privacy.exported',user.id);
     return json(res,200,{me:{email:user.email,role:user.role,created:user.created},person:person?{name:person.name,document:person.document,email:person.email,phone:person.phone,bank:person.bank,pix:person.pix,pixType:person.pixType}:null,contracts:c,payments:ps});
    }
    const pr=path.match(/^\/api\/privacy\/([^/]+)\/resolve$/);
    if(pr&&method==='POST'){
     requireRole(user,'admin');const d=await body(req),response=str(d.response,2000,true),r=s.get('SELECT * FROM privacy_requests WHERE id=?',pr[1]);
     if(!r||r.status!=='OPEN')fail(404,'Solicitação aberta não encontrada.');
     s.run("UPDATE privacy_requests SET status='RESOLVED',response=?,resolvedAt=? WHERE id=?",response,now(),r.id);audit(s,user,'privacy.resolved',r.id);return json(res,200,{ok:true});
    }
    if(path==='/api/provider-status'&&method==='GET'){requireRole(user,'admin');return json(res,200,await g.accountReadiness())}
    if(path==='/api/people'&&method==='POST')return json(res,201,{id:registerPerson(s,user,await body(req))});
    if(path==='/api/contracts'&&method==='POST')return json(res,201,{id:newContract(s,user,await body(req))});
    if(path==='/api/notifications/read'&&method==='POST'){s.run('UPDATE notices SET read=1 WHERE userId=?',user.id);return json(res,200,{ok:true})}
    if(path==='/api/password'&&method==='POST'){const d=await body(req);if(!verifyPassword(typeof d.current==='string'&&d.current.length<=128?d.current:'',user.password))fail(403,'Senha atual incorreta.');if(!validPassword(d.password))fail(400,'Senha de 12 a 128 caracteres.');s.transaction(()=>{s.run('UPDATE users SET password=? WHERE id=?',hashPassword(d.password),user.id);s.run('DELETE FROM sessions WHERE userId=? AND token<>?',user.id,digest(cookies(req)[COOKIE]));audit(s,user,'password.changed',user.id)});return json(res,200,{ok:true})}
    if(path==='/api/webhook-status'&&method==='GET'){requireRole(user,'admin');return json(res,200,s.all('SELECT id,type,received,processed,attempts,lastError FROM events ORDER BY received DESC LIMIT 100'))}
    if(path==='/api/audit'&&method==='GET'){requireRole(user,'admin');return json(res,200,s.all('SELECT action,entity,at,actor FROM audit ORDER BY at DESC LIMIT 300'))}
    let m=path.match(/^\/api\/people\/([^/]+)$/);
    if(m&&method==='PATCH'){
     requireRole(user,'admin');const p=s.get('SELECT * FROM people WHERE id=?',m[1]);if(!p)fail(404,'Cadastro não encontrado.');const d=await body(req);
     // Financial destination and identity are immutable once any charge is issued. Changes require manual migration.
     const active=s.get('SELECT p.id FROM payments p JOIN contracts c ON p.contractId=c.id WHERE (c.seller=? OR c.buyer=?) AND (p.providerId IS NOT NULL OR p.issueState<>\'new\') LIMIT 1',p.id,p.id);
     if(active)fail(409,'Dados vinculados a cobranças emitidas; alteração bloqueada para evitar repasse incorreto.');
     const name=str(d.name,120,true),doc=str(d.document,30,true),bank=str(d.bank,120),pix=str(d.pix,140),pixType=str(d.pixType,6),wallet=str(d.wallet,100),phone=str(d.phone,30);
     if(pix&&!['CPF','CNPJ','EMAIL','PHONE','EVP'].includes(pixType))fail(400,'Tipo de Pix inválido.');
     if((p.providerCustomer||s.get('SELECT id FROM contracts WHERE seller=? OR buyer=? LIMIT 1',p.id,p.id))&&(doc!==p.document||name!==p.name))fail(409,'Identidade vinculada a contrato ou provedor. Não pode ser alterada.');
     s.run('UPDATE people SET name=?,document=?,phone=?,bank=?,pix=?,pixType=?,wallet=?,providerNotifications=? WHERE id=?',name,doc,phone,bank,pix,pixType,wallet,d.providerNotifications===true?1:0,p.id);audit(s,user,'person.updated',p.id);return json(res,200,{ok:true})
    }
    m=path.match(/^\/api\/contracts\/([^/]+)\/(issue|deliver|accept)$/);
    if(m&&method==='POST'){
     const c=authorizeContract(s,user,m[1]);
     if(m[2]==='accept'){if(!['seller','buyer'].includes(user.role))fail(403,'O aceite pertence às partes.');const field=user.role==='seller'?'sellerAcceptedAt':'buyerAcceptedAt';s.transaction(()=>{s.run('UPDATE contracts SET '+field+'=COALESCE('+field+',?) WHERE id=?',now(),c.id);audit(s,user,'contract.accepted',c.id)});return json(res,200,{ok:true})}
     contractWriter(user,c);
     if(m[2]==='issue'){if(cfg.mode==='demo'){s.run("UPDATE payments SET providerStatus='DEMO_ISSUED',issueState='issued' WHERE contractId=? AND providerStatus='NOT_ISSUED'",c.id);audit(s,user,'charges.demo-issued',c.id);return json(res,200,{issued:c.count,total:c.count,errors:[]})}if(cfg.mode==='production'){const d=await body(req);if(d.confirm!==c.id||d.total!==c.total||d.count!==c.count)fail(400,'Confirme o contrato, o valor e a quantidade de boletos reais.');if(!c.sellerAcceptedAt||!c.buyerAcceptedAt)fail(409,'Registre o aceite das duas partes antes da emissão real.')}
     return json(res,200,await g.issue(user,c))}
     const pending=s.get("SELECT count(*) n FROM payments WHERE contractId=? AND issueState<>'issued'",c.id).n;if(pending)fail(409,'Emita todas as parcelas antes de enviar.');
     s.transaction(()=>{s.run('UPDATE contracts SET delivery=? WHERE id=?',now(),c.id);s.run('UPDATE payments SET delivery=? WHERE contractId=?',today(),c.id);notify(s,c,'Cobranças disponíveis','As '+c.count+' parcelas estão disponíveis na sua conta.','delivery');audit(s,user,'contract.delivered',c.id)});return json(res,200,{ok:true})
    }
    m=path.match(/^\/api\/payments\/([^/]+)\/(codes|demo-pay|reconcile|payout|reconcile-payout)$/);
    if(m){
     const {p,c}=paymentFor(s,user,m[1]);
     if(m[2]==='codes'&&method==='GET'){if(cfg.mode==='demo')return json(res,200,{demo:true});return json(res,200,await g.paymentCodes(p))}
     if(method!=='POST')fail(405,'Método não permitido.');
     if(m[2]==='demo-pay'){if(cfg.mode!=='demo')fail(403,'Simulação local desabilitada.');if(p.issueState!=='issued')fail(409,'Emita antes de registrar pagamento.');const d=await body(req);return json(res,200,{ok:recordDemo(s,user,p,c,d.method)})}
     if(m[2]==='reconcile')return json(res,200,await g.reconcile(user,p,c));
     if(m[2]==='payout'){
      requireRole(user,'admin');if(cfg.mode==='demo'){if(!p.paidAt||p.splitStatus!=='DEMO_SETTLED')fail(409,'Pagamento não confirmado.');s.transaction(()=>{const r=s.run("UPDATE payments SET payoutStatus='DEMO_DONE',payoutCents=sellerCents WHERE id=? AND payoutStatus='NOT_REQUESTED'",p.id);if(r.changes){notify(s,c,'Repasse simulado','Repasse de 97% registrado.','payment');audit(s,user,'payout.demo',p.id)}});return json(res,200,{status:'DEMO_DONE'})}let confirmedCents;if(cfg.mode==='production'){if(!cfg.productionPayout)fail(403,'Repasse real desabilitado.');const d=await body(req);if(d.confirm!==p.id||d.cents!==p.sellerCents)fail(400,'Confirme o repasse real e o valor.');confirmedCents=d.cents;}
      return json(res,200,await g.payout(user,p,c,confirmedCents))
     }
     if(m[2]==='reconcile-payout'){const d=await body(req);return json(res,200,await g.reconcilePayout(user,p,c,str(d.id,100)))}
    }
    fail(404,'Rota não encontrada.');
   }
   if(!['GET','HEAD'].includes(method))fail(405,'Método não permitido.');
   const relative=path==='/'?'/index.html':decodeURIComponent(path);
   const file=resolve(root,'.'+relative);if(!file.startsWith(root+sep)||!types[extname(file)])fail(404,'Arquivo não encontrado.');
   const content=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)],'Cache-Control':'no-cache'});res.end(method==='HEAD'?undefined:content)
  }catch(e){if(res.headersSent){res.end();return}if(!(e instanceof HttpError)&&e.providerStatus===undefined&&e.code!=='ENOENT')console.error('Falha interna:',e.name);const status=e instanceof HttpError?e.status:e.code==='ENOENT'?404:502;return json(res,status,{error:e instanceof HttpError||e.providerStatus?e.message:e.code==='ENOENT'?'Arquivo não encontrado.':'Operação não concluída. Confira a configuração e a referência no provedor.'})}
 });
 const timer=cfg.mode!=='demo'?setInterval(()=>g.drainEvents().catch(()=>{}),500):null;timer?.unref();
 const poller=cfg.mode==='production'&&cfg.localPolling?setInterval(()=>g.pollPending().catch(()=>{}),120000):null;poller?.unref();
 function stop(){if(timer)clearInterval(timer);if(poller)clearInterval(poller)}
 server.on('close',stop);
 return {server,store:s,billing:g,close:()=>{stop();server.close();s.close()}}
}
