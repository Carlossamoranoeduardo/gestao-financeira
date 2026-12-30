import test from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {createApp} from '../server/http.mjs';
import {addMonths,today} from '../dist/model.mjs';
const root=resolve(import.meta.dirname,'..');
const adminEmail='admin@test.local',password='Strong!Finance2026';
async function start(overrides={}){
 const config={mode:'demo',dbPath:':memory:',staticDir:resolve(root,'dist'),adminEmail,adminPassword:password,...overrides};
 const app=createApp(config);await new Promise(r=>app.server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+app.server.address().port;
 function client(){let cookie='';return {async request(path,method='GET',data,extra={}){const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json','X-App-Request':'1',...(cookie?{Cookie:cookie}:{}),...extra},...(data===undefined?{}:{body:JSON.stringify(data)})});const sc=r.headers.get('set-cookie');if(sc)cookie=sc.split(';')[0];return {status:r.status,headers:r.headers,data:await r.json()}},async login(email=adminEmail,p=password){const r=await this.request('/api/login','POST',{email,password:p});assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/HttpOnly.*SameSite=Strict/);return r}}}
 const close=async()=>{await new Promise(r=>app.server.close(r));app.store.close()};
 return {...app,config,base,client,close}
}
const buyerData=(n=1)=>({type:'buyer',name:'Comprador '+n,document:'01234567890',email:'buyer'+n+'@test.local',password});
const sellerData=(n=1)=>({type:'seller',name:'Vendedor '+n,document:'01234567891',email:'seller'+n+'@test.local',password,wallet:'wallet'+n,pix:'seller'+n+'@test.local',pixType:'EMAIL',bank:'Banco de teste'});
async function addPerson(client,d){const r=await client.request('/api/people','POST',d);assert.equal(r.status,201,JSON.stringify(r));return r.data.id}
async function addContract(client,s,b,count=30,total=3000000){const r=await client.request('/api/contracts','POST',{seller:s,buyer:b,object:'Venda de teste',total,count,first:addMonths(today(),1),terms:'Teste'});assert.equal(r.status,201);return r.data.id}
test('login, autenticação, cadastro persistente, 30 parcelas, aceites, emissão, entrega, pagamento idempotente e repasse demo',async t=>{
 const a=await start();t.after(a.close);
 const outsider=a.client(),admin=a.client();assert.equal((await outsider.request('/api/state')).status,401);assert.equal((await outsider.request('/api/login','POST',{email:adminEmail,password:'errada'})).status,401);await admin.login();
 const s=await addPerson(admin,sellerData()),b=await addPerson(admin,buyerData()),other=await addPerson(admin,buyerData(2));
 const c=await addContract(admin,s,b);let state=(await admin.request('/api/state')).data;assert.equal(state.contracts.length,1);assert.equal(state.payments.length,30);assert.equal(state.payments.reduce((x,p)=>x+p.cents,0),3000000);
 const seller=a.client(),buyer=a.client(),buyer2=a.client();await seller.login('seller1@test.local');await buyer.login('buyer1@test.local');await buyer2.login('buyer2@test.local');
 assert.equal((await buyer2.request('/api/state')).data.contracts.length,0);
 assert.equal((await buyer2.request('/api/contracts/'+c+'/accept','POST',{})).status,404);
 assert.equal((await buyer.request('/api/people','POST',buyerData(3))).status,403);
 assert.equal((await seller.request('/api/contracts/'+c+'/accept','POST',{})).status,200);
 assert.equal((await buyer.request('/api/contracts/'+c+'/accept','POST',{})).status,200);
 assert.equal((await admin.request('/api/contracts/'+c+'/deliver','POST',{})).status,409);
 assert.equal((await seller.request('/api/contracts/'+c+'/issue','POST',{})).data.issued,30);
 assert.equal((await seller.request('/api/contracts/'+c+'/deliver','POST',{})).status,200);
 state=(await buyer.request('/api/state')).data;assert.ok(state.contracts[0].sellerAcceptedAt&&state.contracts[0].buyerAcceptedAt);assert.ok(state.notifications.some(n=>n.type==='delivery'));assert.equal(state.payments.length,30);assert.equal(state.payments[0].sellerCents,undefined);
 const p=state.payments[0].id;
 assert.equal((await buyer.request('/api/payments/'+p+'/demo-pay','POST',{method:'Pix'})).status,403);
 assert.equal((await admin.request('/api/payments/'+p+'/demo-pay','POST',{method:'Pix'})).data.ok,true);
 assert.equal((await admin.request('/api/payments/'+p+'/demo-pay','POST',{method:'Boleto'})).data.ok,false);
 assert.equal((await admin.request('/api/payments/'+p+'/payout','POST',{})).data.status,'DEMO_DONE');
 assert.equal((await admin.request('/api/payments/'+p+'/payout','POST',{})).data.status,'DEMO_DONE');
 state=(await admin.request('/api/state')).data;let paid=state.payments.find(x=>x.id===p);assert.equal(paid.sellerCents,97000);assert.equal(paid.managementCents,3000);assert.equal(paid.payoutCents,97000);assert.equal(paid.payoutStatus,'DEMO_DONE');
 assert.equal(state.notifications.filter(x=>x.title==='Pagamento confirmado (simulação)').length,1);assert.ok((await admin.request('/api/audit')).data.length>5);
 assert.equal((await admin.request('/api/notifications/read','POST',{})).status,200);assert.ok((await admin.request('/api/state')).data.notifications.every(n=>n.read===1));
 assert.equal((await admin.request('/api/logout','POST',{})).status,200);assert.equal((await admin.request('/api/state')).status,401)
});
test('SQLite persiste dados e senhas nunca ficam em texto puro',async t=>{
 const dir=mkdtempSync(resolve(tmpdir(),'gf-test-')),dbPath=resolve(dir,'test.sqlite');
 let a=await start({dbPath});let admin=a.client();await admin.login();const s=await addPerson(admin,sellerData()),b=await addPerson(admin,buyerData());const c=await addContract(admin,s,b,3,10000);
 const hash=a.store.get("SELECT password FROM users WHERE email=?",adminEmail).password;assert.notEqual(hash,password);assert.match(hash,/^[a-f0-9]{32}:[a-f0-9]{128}$/);
 await a.close();a=await start({dbPath});t.after(async()=>{await a.close();rmSync(dir,{recursive:true,force:true})});admin=a.client();await admin.login();const state=(await admin.request('/api/state')).data;assert.equal(state.contracts[0].id,c);assert.equal(state.payments.reduce((x,p)=>x+p.cents,0),10000);assert.equal(state.payments.length,3)
});
test('CSRF, validade, restrições de acesso e entrega sem emissão',async t=>{
 const a=await start();t.after(a.close);let admin=a.client();await admin.login();const s=await addPerson(admin,sellerData()),b=await addPerson(admin,buyerData());
 assert.equal((await admin.request('/api/contracts','POST',{seller:s,buyer:b,total:10000,count:30,first:'2027-02-30',object:'Inválido'})).status,400);
 assert.equal((await admin.request('/api/contracts','POST',{seller:s,buyer:b,total:10000,count:30,first:addMonths(today(),1),object:'CSRF'},{Origin:'https://malicioso.example'})).status,403);
 assert.equal((await admin.request('/api/people','POST',buyerData(3),{'X-App-Request':'0'})).status,403);
 assert.equal((await fetch(a.base+'/')).status,200);
});
test('Sandbox integrado: emissão única, Pix/barcode, webhook autenticado, split e transferência confirmada (API simulada)',async t=>{
 let customer,charges=new Map(),calls=0,transfer;const key='TEST-secret-1234567890-1234567890-1234';
 const gateway={
  async findCustomer(){return customer||null},
  async createCustomer(p){return customer={id:'cus_1',externalReference:p.id}},
  async findCharge(ref){return charges.get(ref)||null},
  async issueCharge({p,buyer,seller}){calls++;const q={id:'pay_'+calls,externalReference:p.id,customer:buyer.providerCustomer,dueDate:p.due,value:p.cents/100,status:'PENDING',billingType:'BOLETO',invoiceUrl:'https://sandbox.asaas.com/i/test',bankSlipUrl:'https://sandbox.asaas.com/b/test',split:[{walletId:seller.wallet,status:'PENDING'}]};charges.set(p.id,q);return q},
  async getCharge(id){return [...charges.values()].find(q=>q.id===id)},
  async pix(){return {payload:'pix_sandbox',encodedImage:'aW1hZ2U='}},
  async barcode(){return {identificationField:'00000000000'}}
 };
 const sellerGatewayFactory=()=>({async request(){return {data:[{paymentId:'pay_1',status:'DONE',totalValue:969.03}]}},async transfer({cents,reference}){assert.equal(cents,96903);return transfer={id:'trf_test',status:'PENDING',value:cents/100,externalReference:reference}},async getTransfer(){return {...transfer,status:'DONE'}}});
 const a=await start({mode:'sandbox',gateway,webhookToken:key,sellerKeys:{wallet1:'sandbox-test'},sellerGatewayFactory});t.after(a.close);
 const admin=a.client();await admin.login();const s=await addPerson(admin,sellerData()),b=await addPerson(admin,buyerData());const c=await addContract(admin,s,b,1,100000);
 let r=await admin.request('/api/contracts/'+c+'/issue','POST',{});assert.equal(r.data.issued,1,JSON.stringify(r.data));r=await admin.request('/api/contracts/'+c+'/issue','POST',{});assert.equal(calls,1);assert.equal(r.data.issued,1);
 let p=(await admin.request('/api/state')).data.payments[0];const buyer=a.client();await buyer.login('buyer1@test.local');const codes=await buyer.request('/api/payments/'+p.id+'/codes');assert.equal(codes.data.pix.payload,'pix_sandbox');assert.equal(codes.data.barcode,'00000000000');
 assert.equal((await admin.request('/api/payments/'+p.id+'/demo-pay','POST',{method:'Pix'})).status,403);
 const q=charges.get(p.id);Object.assign(q,{status:'RECEIVED',netValue:999,paymentDate:today(),split:[{walletId:'wallet1',status:'DONE',totalValue:969.03}]});
 const event={id:'evt_1',event:'PAYMENT_SPLIT_DONE',payment:{id:q.id}};
 assert.equal((await a.client().request('/api/webhooks/asaas','POST',event)).status,401);
 assert.equal((await a.client().request('/api/webhooks/asaas','POST',event,{'asaas-access-token':key})).data.accepted,true);
 assert.equal((await a.client().request('/api/webhooks/asaas','POST',event,{'asaas-access-token':key})).data.duplicate,true);
 await a.billing.drainEvents();p=(await admin.request('/api/state')).data.payments[0];assert.equal(p.sellerCents,96903);assert.equal(p.managementCents,2997);assert.equal(p.splitStatus,'SETTLED');
 const payout=await admin.request('/api/payments/'+p.id+'/payout','POST',{});assert.equal(payout.data.status,'PENDING',JSON.stringify(payout.data));
 const again=await admin.request('/api/payments/'+p.id+'/payout','POST',{});assert.equal(again.data.id,'trf_test');
 const webhook=await a.client().request('/api/webhooks/asaas','POST',{id:'evt_2',event:'TRANSFER_DONE',transfer:{id:'trf_test'}},{'asaas-access-token':key});assert.equal(webhook.status,200);
 await a.billing.drainEvents();p=(await admin.request('/api/state')).data.payments[0];assert.equal(p.payoutStatus,'DONE');assert.equal(p.payoutCents,96903);
});
test('Emissão ambígua não é repetida automaticamente',async t=>{
 let customer,attempts=0;
 const gateway={async findCustomer(){return customer||null},async createCustomer(p){return customer={id:'cus_1',externalReference:p.id}},async findCharge(){return null},async issueCharge(){attempts++;throw Error('timeout')}};
 const a=await start({mode:'sandbox',gateway});t.after(a.close);const admin=a.client();await admin.login();const s=await addPerson(admin,sellerData()),b=await addPerson(admin,buyerData());const c=await addContract(admin,s,b,1,10000);
 let r=await admin.request('/api/contracts/'+c+'/issue','POST',{});assert.equal(r.data.issued,0);assert.equal(r.data.errors.length,1);
 r=await admin.request('/api/contracts/'+c+'/issue','POST',{});assert.equal(r.data.issued,0);assert.equal(attempts,1);
});
test('30 boletos cobrados em lotes de 5 sem duplicação e soma preservada',async t=>{
 let customer,charges=new Map(),calls=0;
 const gateway={async findCustomer(){return customer||null},async createCustomer(p){return customer={id:'cus_1',externalReference:p.id}},async findCharge(ref){return charges.get(ref)||null},async issueCharge({p,buyer,seller}){const q={id:'pay_'+(++calls),customer:buyer.providerCustomer,externalReference:p.id,dueDate:p.due,value:p.cents/100,status:'PENDING',billingType:'BOLETO',split:[{walletId:seller.wallet,status:'PENDING'}]};charges.set(p.id,q);return q}};
 const a=await start({mode:'sandbox',gateway});t.after(a.close);const admin=a.client();await admin.login();const seller=await addPerson(admin,sellerData()),buyer=await addPerson(admin,buyerData());const c=await addContract(admin,seller,buyer,30,3000001);
 for(let i=1;i<=6;i++){const r=await admin.request('/api/contracts/'+c+'/issue','POST',{});assert.equal(r.data.issued,i*5,JSON.stringify(r.data));assert.deepEqual(r.data.errors,[])}
 await admin.request('/api/contracts/'+c+'/issue','POST',{});assert.equal(calls,30);assert.equal([...charges.values()].reduce((v,x)=>v+Math.round(x.value*100),0),3000001)
});
test('Webhook recebido fica persistido até processamento e reenvio não duplica fila',async t=>{
 const gateway={};const a=await start({mode:'sandbox',gateway,webhookToken:'test_webhook_12345678901234567890123'});t.after(a.close);const client=a.client(),event={id:'evt-test',event:'UNKNOWN_EVENT'};const h={'asaas-access-token':'test_webhook_12345678901234567890123'};
 assert.equal((await client.request('/api/webhooks/asaas','POST',event,h)).data.accepted,true);assert.equal((await client.request('/api/webhooks/asaas','POST',event,h)).data.duplicate,true);assert.equal(a.store.get('SELECT count(*) n FROM events').n,1);await a.billing.drainEvents();assert.ok(a.store.get("SELECT processed FROM events WHERE id='evt-test'").processed)
});

const liveToken='PROD-mock-webhook-123456789012345678';
function mockLiveGateway({owner='01234567891',approved=true,wallet='issuer-wallet'}={}){
 let customer=null, calls=0;const charges=new Map();
 return {charges,get calls(){return calls},async accountStatus(){return {general:approved?'APPROVED':'PENDING'}},async wallet(){return {id:wallet}},async commercialInfo(){return {cpfCnpj:owner}},
 async findCustomer(){return customer},async createCustomer(b){return customer={id:'cus_mock',externalReference:b.id}},
 async findCharge(ref){return charges.get(ref)||null},
 async issueCharge({p,buyer,seller,single}){const q={id:'pay_mock_'+(++calls),customer:buyer.providerCustomer,externalReference:p.id,dueDate:p.due,value:p.cents/100,status:'PENDING',billingType:'BOLETO',invoiceUrl:'https://www.asaas.com/i/mock',bankSlipUrl:'https://www.asaas.com/b/mock',split:single?[]:[{walletId:seller.wallet,percentualValue:97,status:'PENDING'}]};charges.set(p.id,q);return q},
 async getCharge(id){return [...charges.values()].find(x=>x.id===id)},async pix(){return {payload:'pix_mock'}},async barcode(){return {identificationField:'123456'}},async transfer(){throw Error('Forbidden mock transfer')}
 };
}
async function liveFixture(t,overrides={}){
 const gateway=overrides.gateway||mockLiveGateway();
 const a=await start({mode:'production',billingProfile:'single',realCharges:true,ownerDocument:'01234567891',webhookToken:liveToken,gateway,...overrides});t.after(a.close);
 const admin=a.client();await admin.login();
 const seller=await addPerson(admin,{...sellerData(),wallet:overrides.billingProfile==='split'?'wallet1':''}),buyer=await addPerson(admin,buyerData());
 const c=await addContract(admin,seller,buyer,1,1000),path='/api/contracts/'+c+'/issue';
 const data={confirm:c,total:1000,count:1};
 const sellerClient=a.client(),buyerClient=a.client();await sellerClient.login('seller1@test.local');await buyerClient.login('buyer1@test.local');
 return {a,admin,c,path,data,gateway,sellerClient,buyerClient,async accept(){await sellerClient.request('/api/contracts/'+c+'/accept','POST',{});await buyerClient.request('/api/contracts/'+c+'/accept','POST',{})}};
}
test('Produção conta única: exige dupla aceitação, confirmação explícita, concilia R$10 e não simula split nem transferência',async t=>{
 const f=await liveFixture(t);
 assert.equal((await f.admin.request(f.path,'POST',{})).status,400);
 assert.equal((await f.admin.request(f.path,'POST',f.data)).status,409);
 await f.accept();
 assert.equal((await f.admin.request(f.path,'POST',{...f.data,total:100})).status,400);
 assert.equal((await f.admin.request('/api/provider-status')).data.general,'APPROVED');
 let r=await f.admin.request(f.path,'POST',f.data);assert.equal(r.data.issued,1,JSON.stringify(r.data));
 await f.admin.request(f.path,'POST',f.data);assert.equal(f.gateway.calls,1);
 let p=(await f.admin.request('/api/state')).data.payments[0];assert.equal(p.cents,1000);
 const codes=await f.buyerClient.request('/api/payments/'+p.id+'/codes');assert.equal(codes.data.pix.payload,'pix_mock');
 assert.equal((await f.admin.request('/api/payments/'+p.id+'/demo-pay','POST',{method:'Pix'})).status,403);
 Object.assign(f.gateway.charges.get(p.id),{status:'RECEIVED',netValue:8,paymentDate:today()});
 await f.a.billing.pollPending();p=(await f.admin.request('/api/state')).data.payments[0];
 assert.equal(p.sellerCents,800);assert.equal(p.managementCents,0);assert.equal(p.splitStatus,'NOT_APPLICABLE');
 assert.equal((await f.admin.request('/api/payments/'+p.id+'/payout','POST',{confirm:p.id,cents:800})).status,403);
 assert.ok((await f.admin.request('/api/state')).data.notifications.some(n=>n.title==='Pagamento confirmado · Produção'));
});
test('Produção bloqueia conta não aprovada ou de titular divergente',async t=>{
 for(const gateway of [mockLiveGateway({approved:false}),mockLiveGateway({owner:'11111111111'})]){
  const f=await liveFixture(t,{gateway});await f.accept();
  assert.equal((await f.admin.request(f.path,'POST',f.data)).status,409);assert.equal(gateway.calls,0);
 }
});
test('Produção split: carteira aprovada de outro titular, liquidação via webhook e 97/3 do líquido, repasse manual bloqueado por padrão',async t=>{
 const sellerGateway=mockLiveGateway({wallet:'wallet1'}),f=await liveFixture(t,{billingProfile:'split',sellerKeys:{wallet1:'seller-mock'},sellerGatewayFactory:()=>sellerGateway});
 await f.accept();const r=await f.admin.request(f.path,'POST',f.data);assert.equal(r.data.issued,1,JSON.stringify(r.data));
 let p=(await f.admin.request('/api/state')).data.payments[0];
 Object.assign(f.gateway.charges.get(p.id),{status:'RECEIVED',netValue:9,paymentDate:today(),split:[{walletId:'wallet1',percentualValue:97,status:'DONE',totalValue:8.73}]});
 const e={id:'evt-real-mock',event:'PAYMENT_SPLIT_DONE',payment:{id:p.providerId}};
 assert.equal((await f.a.client().request('/api/webhooks/asaas','POST',e)).status,401);
 assert.equal((await f.a.client().request('/api/webhooks/asaas','POST',e,{'asaas-access-token':liveToken})).data.accepted,true);
 await f.a.billing.drainEvents();p=(await f.admin.request('/api/state')).data.payments[0];assert.equal(p.sellerCents,873);assert.equal(p.managementCents,27);assert.equal(p.splitStatus,'SETTLED');
 assert.equal((await f.admin.request('/api/payments/'+p.id+'/payout','POST',{confirm:p.id,cents:873})).status,403);
});
test('Produção falha fechada sem autorização de movimento real',()=>{
 assert.throws(()=>createApp({mode:'production',dbPath:':memory:',staticDir:resolve(root,'dist'),billingProfile:'single',webhookToken:liveToken}),/não autorizada/);
});
test('proteção de Host e dados pessoais: solicitações isoladas e exportação sem credenciais',async t=>{
 const a=await start();t.after(a.close);const admin=a.client();await admin.login();
 const seller=await addPerson(admin,sellerData()),buyer=await addPerson(admin,buyerData()),other=await addPerson(admin,buyerData(2));
 const c=await addContract(admin,seller,buyer,1,1000);const bc=a.client(),oc=a.client();await bc.login('buyer1@test.local');await oc.login('buyer2@test.local');
 const badHost=await new Promise((ok,no)=>{const rq=http.request(a.base+'/api/state',{headers:{Host:'fake-attacker.example'}},res=>{res.resume();ok(res.statusCode)});rq.on('error',no);rq.end()});assert.equal(badHost,403);
 const k=await bc.request('/api/privacy','POST',{kind:'access',details:'Revisar meus dados.'});
 assert.equal(k.status,201);assert.equal((await oc.request('/api/privacy')).data.requests.length,0);
 assert.equal((await oc.request('/api/privacy/'+k.data.id+'/resolve','POST',{response:'indevido'})).status,403);
 const e=await bc.request('/api/privacy/export');assert.equal(e.status,200);assert.equal(e.data.contracts[0].id,c);assert.equal(e.data.person.name,'Comprador 1');assert.equal(e.data.person.providerCustomer,undefined);assert.equal(e.data.me.password,undefined);
 assert.equal((await admin.request('/api/privacy')).data.requests.length,1);
 assert.equal((await admin.request('/api/privacy/'+k.data.id+'/resolve','POST',{response:'Resposta registrada pelo responsável.'})).status,200);
 assert.equal((await bc.request('/api/privacy')).data.requests[0].status,'RESOLVED');assert.equal((await oc.request('/api/privacy/export')).data.contracts.length,0)
});
test('repasse automático real só após autorização, split efetivo e destino na allowlist (mock)',async t=>{
 const sg=mockLiveGateway({wallet:'wallet1'});let transfers=0;
 sg.request=async()=>({data:[{paymentId:'pay_mock_1',status:'DONE',totalValue:8.73}]});
 sg.transfer=async({cents,pix,reference})=>{transfers++;assert.equal(cents,873);assert.equal(pix,'seller1@test.local');return {id:'trf_mock',status:'PENDING',value:8.73,externalReference:reference}};
 const f=await liveFixture(t,{billingProfile:'split',sellerKeys:{wallet1:'mock'},sellerGatewayFactory:()=>sg,productionPayout:true,autoPayout:true,secure:true,payoutAllowlist:{wallet1:{pix:'seller1@test.local',pixType:'EMAIL'}}});
 await f.accept();const issued=await f.admin.request(f.path,'POST',f.data);assert.equal(issued.data.issued,1,JSON.stringify(issued.data));
 const p=(await f.admin.request('/api/state')).data.payments[0];
 Object.assign(f.gateway.charges.get(p.id),{status:'RECEIVED',netValue:9,paymentDate:today(),split:[{walletId:'wallet1',percentualValue:97,status:'DONE',totalValue:8.73}]});
 const e={id:'mock-production-event',event:'PAYMENT_SPLIT_DONE',payment:{id:p.providerId}};
 // An unauthorized request doesn't trigger a real-mode transfer (mock gateway).
 assert.equal((await f.a.client().request('/api/webhooks/asaas','POST',e)).status,401);assert.equal(transfers,0);
 await f.a.client().request('/api/webhooks/asaas','POST',e,{'asaas-access-token':liveToken});await f.a.billing.drainEvents();
 assert.equal(transfers,1);assert.equal((await f.admin.request('/api/state')).data.payments[0].payoutId,'trf_mock');
 await f.a.client().request('/api/webhooks/asaas','POST',e,{'asaas-access-token':liveToken});await f.a.billing.drainEvents();assert.equal(transfers,1);
});
