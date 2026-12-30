import test from 'node:test';import assert from 'node:assert/strict';
import {createInstallments,addMonths,split,simulatePayment,totals,status} from '../dist/model.mjs';
test('30 parcelas preservam o total em centavos',()=>{const p=createInstallments('C',100001,30,'2026-12-31');assert.equal(p.length,30);assert.equal(p.reduce((a,x)=>a+x.cents,0),100001);assert.equal(p[1].due,'2027-01-31');assert.equal(p[2].due,'2027-02-28');assert.equal(p[3].due,'2027-03-31')});
test('vencimentos ajustam corretamente datas em anos bissextos',()=>assert.equal(addMonths('2028-01-31',1),'2028-02-29'));
test('split conserva todo valor, inclusive arredondamento',()=>{for(let n=1;n<100001;n+=9){const a=split(n);assert.equal(a.seller+a.management,n)}assert.deepEqual(split(100000),{seller:97000,management:3000})});
test('pagamento repetido não gera novo pagamento',()=>{let p=createInstallments('C',100000,1,'2026-12-29')[0];assert.equal(simulatePayment(p,'Pix'),true);assert.equal(simulatePayment(p,'Boleto'),false);assert.equal(p.method,'Pix');assert.equal(totals([p]).received,100000);assert.equal(totals([p]).management,3000)});
test('identifica vencimento não pago e prazo futuro',()=>{let p=createInstallments('C',100000,1,'2026-12-29')[0];assert.equal(status(p,'2026-12-30'),'late');assert.equal(status(p,'2026-12-29'),'pending')});
test('rejeita valor e quantidade inválidos',()=>assert.throws(()=>createInstallments('C',1,30,'2026-12-29')));
