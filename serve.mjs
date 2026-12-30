import {existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createApp} from './server/http.mjs';
const root=dirname(fileURLToPath(import.meta.url));
if(existsSync(resolve(root,'.env')))process.loadEnvFile(resolve(root,'.env'));
const mode=process.env.APP_MODE||'demo',host=process.env.APP_BIND||'127.0.0.1',port=Number(process.env.PORT||8080);
const publicOrigin=process.env.APP_PUBLIC_ORIGIN||process.env.RENDER_EXTERNAL_URL;
if(publicOrigin){const u=new URL(publicOrigin);if(u.protocol!=='https:'||u.origin!==publicOrigin||u.username||u.password)throw Error('APP_PUBLIC_ORIGIN deve ser uma origem HTTPS, sem barra final, usuário ou caminho.');}
const secure=!!publicOrigin;
const local=['127.0.0.1','localhost','::1'].includes(host),demo=mode==='demo'&&local&&!process.env.ADMIN_PASSWORD;
if(!local&&(!process.env.ADMIN_PASSWORD||!secure))throw Error('Acesso externo requer senha ADMIN_PASSWORD própria e APP_PUBLIC_ORIGIN HTTPS (proxy TLS).');
if(mode==='sandbox'&&(!process.env.ADMIN_PASSWORD||!process.env.ASAAS_SANDBOX_KEY||!process.env.ASAAS_WEBHOOK_TOKEN||process.env.ASAAS_WEBHOOK_TOKEN.length<32))throw Error('Sandbox requer ADMIN_PASSWORD, ASAAS_SANDBOX_KEY e ASAAS_WEBHOOK_TOKEN com 32+ caracteres.');
const production=mode==='production',billingProfile=production?process.env.ASAAS_PRODUCTION_BILLING:'split';
if(production){
 if(process.env.ASAAS_ENABLE_REAL_CHARGES!=='YES')throw Error('Produção bloqueada. Configure ASAAS_ENABLE_REAL_CHARGES=YES conscientemente.');
 if(!['single','split'].includes(billingProfile))throw Error('Defina ASAAS_PRODUCTION_BILLING=single ou split.');
 if(!process.env.ADMIN_PASSWORD||process.env.ADMIN_PASSWORD.startsWith('SUBSTITUA_')||!process.env.ADMIN_EMAIL||!process.env.ASAAS_PRODUCTION_KEY||!process.env.ASAAS_WEBHOOK_TOKEN||process.env.ASAAS_WEBHOOK_TOKEN.length<32)throw Error('Produção requer administrador, chave Asaas de Produção e token webhook de 32+ caracteres.');
 if(process.env.ASAAS_AUTOMATIC_PAYOUT==='true')throw Error('ASAAS_AUTOMATIC_PAYOUT serve apenas para Sandbox.');
 if(process.env.ASAAS_PRODUCTION_AUTOMATIC_PAYOUT==='YES'&&(billingProfile!=='split'||process.env.ASAAS_PRODUCTION_PAYOUT!=='true'||!secure))throw Error('Repasse automático real requer perfil split, repasse autorizado, HTTPS e webhook.');
 if(billingProfile==='single'&&(!/^\d{11}$|^\d{14}$/.test((process.env.ASAAS_PRODUCTION_OWNER_DOCUMENT||'').replace(/\D/g,''))))throw Error('Informe o CPF/CNPJ do titular da conta real em ASAAS_PRODUCTION_OWNER_DOCUMENT.');
}
const cfg={mode,billingProfile,controllerName:process.env.PRIVACY_CONTROLLER_NAME,privacyContact:process.env.PRIVACY_CONTACT,realCharges:production,productionPayout:production&&billingProfile==='split'&&process.env.ASAAS_PRODUCTION_PAYOUT==='true',payoutAllowlist:production?JSON.parse(process.env.ASAAS_PRODUCTION_PAYOUT_ALLOWLIST_JSON||'{}'):{},ownerDocument:process.env.ASAAS_PRODUCTION_OWNER_DOCUMENT,localPolling:production&&process.env.ASAAS_LOCAL_RECONCILIATION==='true',dbPath:resolve(root,process.env.DB_PATH||('data/'+mode+'.sqlite')),staticDir:resolve(root,'dist'),adminEmail:process.env.ADMIN_EMAIL||'admin@demo.local',adminPassword:process.env.ADMIN_PASSWORD||(demo?'Demo!Finance2026':''),seedDemo:demo,secure,publicOrigin,asaasKey:production?process.env.ASAAS_PRODUCTION_KEY:process.env.ASAAS_SANDBOX_KEY,webhookToken:process.env.ASAAS_WEBHOOK_TOKEN,sellerKeys:JSON.parse((production?process.env.ASAAS_PRODUCTION_SELLER_KEYS_JSON:process.env.ASAAS_SELLER_KEYS_JSON)||'{}'),autoPayout:production?process.env.ASAAS_PRODUCTION_AUTOMATIC_PAYOUT==='YES':process.env.ASAAS_AUTOMATIC_PAYOUT==='true'};
const app=createApp(cfg);app.server.listen(port,host,()=>{console.log('Gestão Financeira | '+mode);if(production)console.log('ATENÇÃO: DINHEIRO REAL | '+billingProfile+' | repasse automático '+(cfg.autoPayout?'ATIVO':'desativado'));console.log('Abra '+(cfg.publicOrigin||'http://'+host+':'+port));if(demo)console.log('Login de teste: admin@demo.local / Demo!Finance2026\nVendedor: vendedor@demo.local / Demo!Finance2026\nComprador: comprador@demo.local / Demo!Finance2026');else console.log('Utilize a conta de administrador definida no ambiente.');});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{app.close();process.exit(0)});
