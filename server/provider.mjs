export class Asaas {
  constructor({key,mode='sandbox',fetcher=fetch}){if(!key)throw Error('Configure a chave API no servidor.');if(!['sandbox','production'].includes(mode))throw Error('Ambiente Asaas inválido.');if(mode==='production'&&/\$aact_hmlg_/i.test(key))throw Error('Chave Sandbox não pode ser usada em Produção.');if(mode==='sandbox'&&/\$aact_prod_/i.test(key))throw Error('Chave de produção não pode ser usada em Sandbox.');this.key=key;this.mode=mode;this.fetcher=fetcher;this.base=mode==='production'?'https://api.asaas.com/v3':'https://api-sandbox.asaas.com/v3'}
  async request(path,method='GET',body){
    if(!path.startsWith('/')||path.includes('://'))throw Error('Endpoint inválido');
    const r=await this.fetcher(this.base+path,{method,headers:{'Content-Type':'application/json',access_token:this.key,'User-Agent':'Gestao-Financeira/2.0'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000),redirect:'error'});
    if(!r.ok){const e=Error('API Asaas: HTTP '+r.status+'. Verifique a operação no painel do ambiente selecionado.');e.providerStatus=r.status;throw e}return r.json()
  }
  async single(path){const result=await this.request(path);if(!Array.isArray(result.data)||result.data.length>1||result.hasMore)throw Error('Referência não exclusiva no provedor. Requer revisão.');return result.data[0]||null}
  accountStatus(){return this.request('/myAccount/status/')}
  commercialInfo(){return this.request('/myAccount/commercialInfo/')}
  wallet(){return this.request('/wallets/')}
  findCustomer(ref){return this.single('/customers?externalReference='+encodeURIComponent(ref)+'&limit=2')}
  createCustomer(p){return this.request('/customers','POST',{name:p.name,cpfCnpj:p.document.replace(/\D/g,''),email:p.email||undefined,mobilePhone:p.phone||undefined,externalReference:p.id,notificationDisabled:!p.providerNotifications})}
  findCharge(ref){return this.single('/payments?externalReference='+encodeURIComponent(ref)+'&limit=2')}
  issueCharge({p,c,buyer,seller,single=false}){return this.request('/payments','POST',{customer:buyer.providerCustomer,billingType:'BOLETO',value:p.cents/100,dueDate:p.due,description:'Contrato '+c.id+' - parcela '+p.number+'/'+c.count,externalReference:p.id,...(single?{}:{split:[{walletId:seller.wallet,percentualValue:97}]})})}
  getCharge(id){return this.request('/payments/'+encodeURIComponent(id))}
  pix(id){return this.request('/payments/'+encodeURIComponent(id)+'/pixQrCode')}
  barcode(id){return this.request('/payments/'+encodeURIComponent(id)+'/identificationField')}
  findTransfer(ref){return this.single('/transfers?externalReference='+encodeURIComponent(ref)+'&limit=2')}
  getTransfer(id){return this.request('/transfers/'+encodeURIComponent(id))}
  transfer({cents,pix,pixType,reference}){return this.request('/transfers','POST',{value:cents/100,operationType:'PIX',pixAddressKey:pix,pixAddressKeyType:pixType,externalReference:reference,description:'Repasse contratual '+reference})}
}
