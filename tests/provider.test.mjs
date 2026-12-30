import test from 'node:test';
import assert from 'node:assert/strict';
import {Asaas} from '../server/provider.mjs';
test('adaptador ativo usa exclusivamente endpoint Sandbox, boleto e split 97%',async()=>{
 const requests=[];const g=new Asaas({key:'test-key',fetcher:async(url,opt)=>{requests.push({url,opt});return {ok:true,json:async()=>({id:'pay_mock'})}}});
 await g.issueCharge({p:{id:'P1',cents:12345,due:'2027-01-01',number:1},c:{id:'C1',count:30},buyer:{providerCustomer:'cus_1'},seller:{wallet:'wallet_1'}});
 const r=requests[0],d=JSON.parse(r.opt.body);assert.equal(r.url,'https://api-sandbox.asaas.com/v3/payments');assert.equal(r.opt.headers.access_token,'test-key');assert.equal(d.value,123.45);assert.equal(d.billingType,'BOLETO');assert.deepEqual(d.split,[{walletId:'wallet_1',percentualValue:97}]);assert.throws(()=>new Asaas({key:'test-key',mode:'invalid'}));
});
test('adaptador ativo busca QR Code Pix e linha digitável',async()=>{const paths=[];const g=new Asaas({key:'test-key',fetcher:async(url)=>{paths.push(url);return {ok:true,json:async()=>({})}}});await g.pix('pay_1');await g.barcode('pay_1');assert.ok(paths[0].endsWith('/payments/pay_1/pixQrCode'));assert.ok(paths[1].endsWith('/payments/pay_1/identificationField'))});
test('adaptador ativo utiliza Pix externo e referência do repasse',async()=>{let d;const g=new Asaas({key:'test-key',fetcher:async(url,opt)=>{assert.ok(url.endsWith('/transfers'));d=JSON.parse(opt.body);return {ok:true,json:async()=>({id:'t1'})}}});await g.transfer({cents:97000,pix:'test@local.example',pixType:'EMAIL',reference:'PAYOUT-1'});assert.equal(d.value,970);assert.equal(d.pixAddressKeyType,'EMAIL');assert.equal(d.externalReference,'PAYOUT-1')});
test('Produção usa exclusivamente host real, permite conta única e split explícito',async()=>{
 const requests=[],g=new Asaas({key:'prod-mock',mode:'production',fetcher:async(url,opt)=>{requests.push({url,opt});return {ok:true,json:async()=>({})}}});
 const input={p:{id:'P1',cents:1000,due:'2027-01-01',number:1},c:{id:'C1',count:1},buyer:{providerCustomer:'cus_1'},seller:{wallet:'seller-wallet'}};
 await g.issueCharge({...input,single:true});await g.issueCharge(input);await g.pix('pay_real_mock');await g.barcode('pay_real_mock');
 assert.ok(requests.every(r=>r.url.startsWith('https://api.asaas.com/v3/')));
 assert.equal(JSON.parse(requests[0].opt.body).value,10);
 assert.equal(JSON.parse(requests[0].opt.body).split,undefined);
 assert.deepEqual(JSON.parse(requests[1].opt.body).split,[{walletId:'seller-wallet',percentualValue:97}]);
 assert.throws(()=>new Asaas({key:'$aact_hmlg_example',mode:'production'}));
 assert.throws(()=>new Asaas({key:'$aact_prod_example',mode:'sandbox'}));
});
