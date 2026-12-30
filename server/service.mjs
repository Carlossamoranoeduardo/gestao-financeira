import {Asaas} from './provider.mjs';
import {audit,notify,fail,contractWriter,requireRole,validDate} from './domain.mjs';
import {now} from './store.mjs';
import {split,today} from '../dist/model.mjs';
const cents=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0?Math.round(v*100):null;
const safeURL=x=>{try{const u=new URL(x);return u.protocol==='https:'&&/(^|\.)asaas\.com$/.test(u.hostname)?u.href:null}catch{return null}};
export class BillingService {
 constructor(store,config){this.s=store;this.cfg=config;this.lock=new Set();this.gateway=config.gateway||(config.mode!=='demo'&&config.asaasKey?new Asaas({key:config.asaasKey,mode:config.mode}):null)}
 get live(){return this.cfg.mode==='production'}
 get single(){return this.live&&this.cfg.billingProfile==='single'}
 get environment(){return this.live?'Produção':'Sandbox'}
 provider(){if(this.cfg.mode==='demo'||!this.gateway)fail(503,'Configure o Asaas no servidor.');return this.gateway}
 async accountReadiness(){const g=this.provider(),status=await g.accountStatus(),wallet=await g.wallet();return {mode:this.cfg.mode,profile:this.cfg.billingProfile||'split',general:status.general,walletId:wallet.walletId||wallet.id||null}}
 async verifyLiveAccount(seller){
  if(!this.live)return;
  const g=this.provider(),status=await g.accountStatus();
  if(status.general!=='APPROVED')fail(409,'Conta Asaas de Produção ainda não aprovada.');
  const own=await g.wallet(),ownWallet=own.walletId||own.id;
  if(!ownWallet)fail(409,'Não foi possível identificar a carteira emissora.');
  const previous=this.s.get("SELECT value FROM app_meta WHERE name='issuerWallet'");
  if(previous&&previous.value!==ownWallet)fail(409,'A conta emissora mudou. Use outro banco de dados.');
  this.s.run("INSERT OR IGNORE INTO app_meta(name,value) VALUES('issuerWallet',?)",ownWallet);
  const document=x=>String(x??'').replace(/\D/g,'');
  if(this.single){
   const info=await g.commercialInfo(),owner=document(this.cfg.ownerDocument);
   if(!owner||document(info.cpfCnpj)!==owner||document(seller.document)!==owner)fail(409,'O vendedor precisa ser o titular da conta de produção. Confira os dados comerciais.');
   if(seller.wallet&&seller.wallet!==ownWallet)fail(409,'Wallet ID informado não pertence à conta emissora.');
   return;
  }
  if(!seller.wallet||seller.wallet===ownWallet)fail(409,'Split exige carteira de vendedor distinta da emissora.');
  const sg=this.sellerGateway(seller),sw=await sg.wallet(),ss=await sg.accountStatus(),si=await sg.commercialInfo();
  if((sw.walletId||sw.id)!==seller.wallet||ss.general!=='APPROVED'||!document(si.cpfCnpj)||document(si.cpfCnpj)!==document(seller.document))fail(409,'Carteira, titular ou aprovação do vendedor não conferem.');
 }
 async pollPending(){
  if(this.polling)return;this.polling=true;
  try{
   const rows=this.s.all("SELECT * FROM payments WHERE providerId IS NOT NULL AND providerStatus IN ('PENDING','CONFIRMED','OVERDUE','AWAITING_RISK_ANALYSIS') AND id>? ORDER BY id LIMIT 5",this.pollCursor||'');
   if(!rows.length){this.pollCursor='';return}
   for(const p of rows){this.pollCursor=p.id;try{const q=await this.provider().getCharge(p.providerId);this.applyCharge(p,q)}catch{}}
  }finally{this.polling=false}
 }
 sellerGateway(seller){const key=this.cfg.sellerKeys?.[seller.wallet];if(!key)fail(409,'Configure a chave Asaas da conta do vendedor no servidor.');return this.cfg.sellerGatewayFactory?.(key)||new Asaas({key,mode:this.cfg.mode})}
 async serial(key,fn){if(this.lock.has(key))fail(409,'Operação já em andamento.');this.lock.add(key);try{return await fn()}finally{this.lock.delete(key)}}
 async resolveBuyer(buyer){const g=this.provider(),s=this.s;return this.serial('customer:'+buyer.id,async()=>{buyer=s.get('SELECT * FROM people WHERE id=?',buyer.id);if(buyer.providerCustomer)return buyer;
 const existing=await g.findCustomer(buyer.id);
 if(existing){if(!existing.id||existing.externalReference!==buyer.id)fail(409,'Cadastro do provedor divergente.');s.run("UPDATE people SET providerCustomer=?,customerState='created' WHERE id=?",existing.id,buyer.id);return s.get('SELECT * FROM people WHERE id=?',buyer.id)}
 if(buyer.customerState==='issuing'||buyer.customerState==='unknown')fail(409,'Emissão de cadastro anteriormente incerta; reconciliar no provedor antes de tentar novamente.');
 s.run("UPDATE people SET customerState='issuing' WHERE id=?",buyer.id);
 try{const result=await g.createCustomer(buyer);if(!result.id)throw Error('Resposta sem identificador');s.run("UPDATE people SET providerCustomer=?,customerState='created' WHERE id=?",result.id,buyer.id);return s.get('SELECT * FROM people WHERE id=?',buyer.id)}
 catch(e){s.run("UPDATE people SET customerState=? WHERE id=?",e.providerStatus===400?'new':'unknown',buyer.id);throw e}
 })}
 validateProviderPayment(q,p,buyer){if(!q?.id||q.externalReference!==p.id||q.customer!==buyer.providerCustomer||cents(q.value)!==p.cents||q.dueDate!==p.due)fail(409,'Cobrança do provedor divergente; revise antes de continuar.')}
 async issue(user,c){
  contractWriter(user,c);const g=this.provider(),s=this.s;return this.serial('issue:'+c.id,async()=>{
  let buyer=s.get('SELECT * FROM people WHERE id=?',c.buyer);const seller=s.get('SELECT * FROM people WHERE id=?',c.seller);
  if(!this.single&&!seller.wallet)fail(400,'Configure o walletId do vendedor antes de emitir.');
  await this.verifyLiveAccount(seller);
  if(!/^\d{11}$|^\d{14}$/.test(buyer.document.replace(/\D/g,'')))fail(400,'CPF/CNPJ do comprador inválido para a API.');
  buyer=await this.resolveBuyer(buyer);
  const errors=[];let issued=0,fresh=0;
  for(let p of s.all('SELECT * FROM payments WHERE contractId=? ORDER BY number',c.id)){
   if(p.providerId){issued++;continue}
   if(fresh>=5)break;
   try{
    let result=await g.findCharge(p.id);
    if(!result){
      if(p.issueState==='issuing'||p.issueState==='unknown')throw Error('Emissão anterior incerta. Consulte a referência no painel Asaas e reconcilie. Não será duplicada.');
      if(p.due<today())throw Error('Vencimento passado. Exige revisão do contrato.');
      s.run("UPDATE payments SET issueState='issuing' WHERE id=?",p.id);
      try{result=await g.issueCharge({p,c,buyer,seller,single:this.single})}catch(e){s.run("UPDATE payments SET issueState=? WHERE id=?",e.providerStatus===400?'new':'unknown',p.id);throw e}
    }
    this.validateProviderPayment(result,p,buyer);
    s.run("UPDATE payments SET providerId=?,providerStatus=?,issueState='issued',invoiceUrl=?,bankSlipUrl=? WHERE id=?",result.id,String(result.status||'PENDING'),safeURL(result.invoiceUrl),safeURL(result.bankSlipUrl),p.id);
    p=s.get('SELECT * FROM payments WHERE id=?',p.id);this.applyCharge(p,result);issued++;fresh++;
   }catch(e){errors.push({number:p.number,message:e.message.slice(0,250)});break}
  }
  audit(s,user,'charges.issue',c.id);return {issued:s.get('SELECT count(*) n FROM payments WHERE contractId=? AND providerId IS NOT NULL',c.id).n,total:c.count,errors}
  })
 }
 applyCharge(p,q,event=''){
  const s=this.s,c=s.get('SELECT * FROM contracts WHERE id=?',p.contractId),buyer=s.get('SELECT * FROM people WHERE id=?',c.buyer),seller=s.get('SELECT * FROM people WHERE id=?',c.seller);
  this.validateProviderPayment(q,p,buyer);
  if(q.id!==p.providerId)fail(409,'ID de cobrança divergente.');
  const status=String(q.status||'PENDING'),received=(this.live?['RECEIVED','DUNNING_RECEIVED']:['RECEIVED','RECEIVED_IN_CASH','DUNNING_RECEIVED']).includes(status),confirmed=received||status==='CONFIRMED',reversed=['REFUNDED','REFUND_REQUESTED','REFUND_IN_PROGRESS','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL'].includes(status);
  let net=confirmed?cents(q.netValue):null,parts=net!==null?(this.single?{seller:net,management:0}:split(net)):{seller:null,management:null},splitStatus=this.single?'NOT_APPLICABLE':p.splitStatus;
  const sp=Array.isArray(q.split)?q.split.find(x=>x.walletId===seller.wallet):null;
  if(this.single){splitStatus='NOT_APPLICABLE';if(Array.isArray(q.split)&&q.split.length)fail(409,'Cobrança sem split apresenta destinatário inesperado.')}
  else if(sp?.status==='DONE')splitStatus='SETTLED';
  else if(sp?.status==='CANCELLED'||event==='PAYMENT_SPLIT_CANCELLED'||event==='PAYMENT_SPLIT_DIVERGENCE_BLOCK')splitStatus='REVIEW';
  else if(!['SETTLED','REVIEW'].includes(splitStatus))splitStatus='PENDING';
  if(this.live&&!this.single&&(!sp||q.split.length!==1||(sp.percentualValue!=null&&sp.percentualValue!==97)))splitStatus='REVIEW';
  const actual=sp?.status==='DONE'?cents(sp.totalValue):null;
  if(this.live&&!this.single&&splitStatus==='SETTLED'&&(actual===null||net===null||Math.abs(actual-split(net).seller)>1))splitStatus='REVIEW';
  if(!this.single&&actual!==null&&net!==null&&actual<=net){parts={seller:actual,management:net-actual}}
  if(reversed){splitStatus='REVIEW';net=null;parts={seller:null,management:null}}
  let paidAt=confirmed?(validDate(q.paymentDate)?q.paymentDate:validDate(q.confirmedDate)?q.confirmedDate:(p.paidAt||today())):null;
  if(!confirmed&&!reversed&&p.paidAt&&status==='PENDING')fail(409,'Estado divergente; confira a cobrança.');
  s.transaction(()=>{
   const latest=s.get('SELECT * FROM payments WHERE id=?',p.id);
   s.run('UPDATE payments SET providerStatus=?,paidAt=?,method=?,netCents=?,sellerCents=?,managementCents=?,splitStatus=?,invoiceUrl=COALESCE(?,invoiceUrl),bankSlipUrl=COALESCE(?,bankSlipUrl) WHERE id=?',status,paidAt,paidAt?(q.billingType==='PIX'?'Pix':q.billingType==='BOLETO'?'Boleto':String(q.billingType||'Confirmado')):null,net,parts.seller,parts.management,splitStatus,safeURL(q.invoiceUrl),safeURL(q.bankSlipUrl),p.id);
   if(confirmed&&!latest.paidAt)notify(s,c,'Pagamento confirmado · '+this.environment,'Parcela '+p.number+'/'+c.count+' confirmada pelo provedor.','payment');
   if(reversed&&latest.providerStatus!==status)notify(s,c,'Revisão financeira necessária','Parcela '+p.number+' com estorno/contestação. Repasse suspenso para revisão.','warning');
   if(splitStatus==='SETTLED'&&latest.splitStatus!=='SETTLED')notify(s,c,'Split liquidado','Parcela '+p.number+' liquidada no '+this.environment+'.','payment');
  })
 }
 async reconcile(user,p,c){contractWriter(user,c);if(!p.providerId)fail(409,'Emita a cobrança antes de conciliar.');const q=await this.provider().getCharge(p.providerId);this.applyCharge(p,q);audit(this.s,user,'payment.reconciled',p.id);return this.s.get('SELECT * FROM payments WHERE id=?',p.id)}
 async paymentCodes(p){if(!p.providerId)fail(409,'Cobrança ainda não emitida.');const g=this.provider();const out=await Promise.allSettled([g.pix(p.providerId),g.barcode(p.providerId)]);const pix=out[0].status==='fulfilled'?out[0].value:null,b=out[1].status==='fulfilled'?out[1].value:null;return {pix:pix?{payload:pix.payload,encodedImage:pix.encodedImage,expirationDate:pix.expirationDate}:null,barcode:b?.identificationField||null,invoiceUrl:p.invoiceUrl,bankSlipUrl:p.bankSlipUrl}}
 async payout(user,p,c,confirmedCents){
  requireRole(user,'admin');const s=this.s;
  if(this.live&&(!this.cfg.productionPayout||this.single))fail(403,'Repasse real desabilitado neste perfil.');
  return this.serial('payout:'+p.id,async()=>{
   p=s.get('SELECT * FROM payments WHERE id=?',p.id);
   if(p.payoutId)return {status:p.payoutStatus,id:p.payoutId};
   if(this.live){const q=await this.provider().getCharge(p.providerId);this.applyCharge(p,q);p=s.get('SELECT * FROM payments WHERE id=?',p.id);if(q.status!=='RECEIVED')fail(409,'Aguarde liquidação real.');if(p.sellerCents!==confirmedCents)fail(409,'Valor do split mudou. Confira e confirme novamente.');}
   if(!p.paidAt||p.splitStatus!=='SETTLED'||!['RECEIVED','RECEIVED_IN_CASH','DUNNING_RECEIVED'].includes(p.providerStatus))fail(409,'Aguarde recebimento e confirmação do split.');
   if(p.payoutStatus==='ISSUING'||p.payoutStatus==='UNKNOWN')fail(409,'Repasse anterior de resultado incerto. Concilie pelo ID no painel do provedor; não será repetido.');
   const seller=s.get('SELECT * FROM people WHERE id=?',c.seller);
   if(!seller.pix||!seller.pixType)fail(400,'O vendedor precisa ter uma chave Pix de destino validada.');
   if(this.live){
    const approved=this.cfg.payoutAllowlist?.[seller.wallet];
    if(!approved||approved.pix!==seller.pix||approved.pixType!==seller.pixType)fail(409,'Destino real não autorizado na lista de repasses do servidor.');
    await this.verifyLiveAccount(seller);
   }
   const gw=this.sellerGateway(seller);
   // Never transfer an estimated amount: verify the actually received split on the seller account.
   const collection=await gw.request('/payments/splits/received?paymentId='+encodeURIComponent(p.providerId)+'&limit=100');
   const items=Array.isArray(collection.data)?collection.data.filter(x=>(x.paymentId===p.providerId||x.payment?.id===p.providerId||x.payment===p.providerId)&&x.status==='DONE'):[];
   if(items.length!==1)fail(409,'Não foi possível verificar exatamente um split liquidado na conta do vendedor.');
   const value=cents(items[0].totalValue??items[0].value);
   if(!Number.isSafeInteger(value)||value<=0||p.netCents===null||value>p.netCents||Math.abs(value-(p.sellerCents??0))>1)fail(409,'Valor efetivo do split divergente. Revise no painel.');
   const reference='PAYOUT-'+p.id;
   s.run("UPDATE payments SET payoutStatus='ISSUING',transferReference=?,payoutCents=?,payoutDestination=? WHERE id=?",reference,value,seller.pix,p.id);
   try{
    const t=await gw.transfer({cents:value,pix:seller.pix,pixType:seller.pixType,reference});
    if(!t.id)throw Error('Transferência sem ID.');
    s.run("UPDATE payments SET payoutId=?,payoutStatus=?,payoutFeeCents=? WHERE id=?",t.id,String(t.status||'PENDING'),cents(t.transferFee),p.id);
    audit(s,user,'payout.requested',p.id);notify(s,c,'Repasse solicitado no '+this.environment,'Parcela '+p.number+' · estado '+String(t.status||'PENDING')+'.','payment');return {id:t.id,status:t.status}
   }catch(e){s.run("UPDATE payments SET payoutStatus='UNKNOWN' WHERE id=?",p.id);throw e}
  })
 }
 async reconcilePayout(user,p,c,id){requireRole(user,'admin');const s=this.s,seller=s.get('SELECT * FROM people WHERE id=?',c.seller);const t=await this.sellerGateway(seller).getTransfer(p.payoutId||id);if(!t.id||!p.transferReference||t.externalReference!==p.transferReference||cents(t.value)!==p.payoutCents)fail(409,'Referência/valor da transferência divergente.');s.run('UPDATE payments SET payoutId=?,payoutStatus=?,payoutFeeCents=? WHERE id=?',t.id,String(t.status||'PENDING'),cents(t.transferFee),p.id);audit(s,user,'payout.reconciled',p.id);return {id:t.id,status:t.status}}
 queueWebhook(data){
  this.provider();if(typeof data?.id!=='string'||data.id.length<1||data.id.length>255||typeof data.event!=='string'||data.event.length>100)fail(400,'Evento inválido.');
  const payload={id:data.id,event:data.event,payment:data.payment?{id:data.payment.id,externalReference:data.payment.externalReference}:undefined,transfer:data.transfer?{id:data.transfer.id,externalReference:data.transfer.externalReference}:undefined};
  const r=this.s.run('INSERT OR IGNORE INTO events(id,type,received,payload,nextAttempt) VALUES(?,?,?,?,?)',data.id,data.event,now(),JSON.stringify(payload),Date.now());
  return r.changes?{accepted:true}:{duplicate:true};
 }
 async drainEvents(){
  if(this.processing)return;this.processing=true;
  try{for(const ev of this.s.all('SELECT * FROM events WHERE processed IS NULL AND attempts<15 AND nextAttempt<=? ORDER BY received LIMIT 20',Date.now())){
   try{await this.webhook(JSON.parse(ev.payload))}catch(e){const delay=Math.min(60*60*1000,1000*(2**Math.min(ev.attempts,12)));this.s.run('UPDATE events SET attempts=attempts+1,nextAttempt=?,lastError=? WHERE id=?',Date.now()+delay,e.message.slice(0,250),ev.id)}
  }}finally{this.processing=false}
 }
 async webhook(data){
  const s=this.s,g=this.provider();
  return this.serial('event:'+data.id,async()=>{
   const event=s.get('SELECT * FROM events WHERE id=?',data.id);if(event?.processed)return {duplicate:true};
   if(data.event.startsWith('PAYMENT_')&&data.payment?.id){
    let p=s.get('SELECT * FROM payments WHERE providerId=?',data.payment.id);
    if(!p&&data.payment.externalReference){p=s.get('SELECT * FROM payments WHERE id=?',data.payment.externalReference);if(p){const c=s.get('SELECT * FROM contracts WHERE id=?',p.contractId),b=s.get('SELECT * FROM people WHERE id=?',c.buyer),q=await g.getCharge(data.payment.id);this.validateProviderPayment(q,p,b);s.run("UPDATE payments SET providerId=?,issueState='issued' WHERE id=?",q.id,p.id);p=s.get('SELECT * FROM payments WHERE id=?',p.id)}}
    if(p){const q=await g.getCharge(p.providerId);this.applyCharge(p,q,data.event);
     if(this.cfg.autoPayout){const latest=s.get('SELECT * FROM payments WHERE id=?',p.id);if(latest.splitStatus==='SETTLED'&&latest.providerStatus==='RECEIVED'&&latest.payoutStatus==='NOT_REQUESTED'){try{await this.payout({id:this.live?'production-auto':'sandbox-auto',role:'admin'},latest,s.get('SELECT * FROM contracts WHERE id=?',p.contractId),latest.sellerCents)}catch(e){notify(s,s.get('SELECT * FROM contracts WHERE id=?',p.contractId),'Repasse requer revisão','Não foi possível concluir automaticamente o repasse. Verifique a parcela.','warning')}}}
    }
   }else if(data.event.startsWith('TRANSFER_')&&data.transfer?.id){const p=s.get('SELECT * FROM payments WHERE payoutId=? OR transferReference=?',data.transfer.id,data.transfer.externalReference||'');if(p)await this.reconcilePayout({id:'webhook',role:'admin'},p,s.get('SELECT * FROM contracts WHERE id=?',p.contractId),data.transfer.id)}
   s.run('UPDATE events SET processed=? WHERE id=?',now(),data.id);return {processed:true}
  })
 }
}
