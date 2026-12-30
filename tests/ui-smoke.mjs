// Optional UI test: npm install --no-save playwright && npx playwright install chromium
// Run npm start in another terminal on a NEW demonstration database first.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
try {
 const errors=[],page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(process.env.GF_TEST_URL||'http://127.0.0.1:8080');
 await page.locator('input[name=email]').fill('admin@demo.local');
 await page.locator('input[name=password]').fill('Demo!Finance2026');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();
 await page.getByRole('heading',{name:'Visão geral'}).waitFor();
 await page.locator('nav').getByRole('button',{name:'Contratos',exact:true}).click();
 await page.getByRole('button',{name:'Detalhes',exact:true}).first().click();
 await page.getByRole('button',{name:'Emitir parcelas (simulação)'}).click();
 await page.waitForFunction(()=>document.querySelector('.modal')?.innerText.includes('30/30'));
 await page.getByRole('button',{name:'Enviar ao portal do comprador'}).click();
 await page.waitForFunction(()=>document.querySelector('.modal')?.innerText.includes('Disponibilização no portal:')&&!document.querySelector('.modal')?.innerText.includes('Disponibilização no portal: —'));
 await page.getByRole('button',{name:'Cobrança',exact:true}).first().click();
 await page.getByRole('button',{name:'Simular Pix',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.modal')?.innerText.includes('DEMO_SETTLED'));
 await page.getByRole('button',{name:'Simular repasse',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.modal')?.innerText.includes('DEMO_DONE'));
 await page.getByRole('button',{name:'Fechar',exact:true}).click();
 await page.locator('nav').getByRole('button',{name:'Relatórios',exact:true}).click();
 await page.getByRole('heading',{name:'Relatórios',exact:true}).waitFor();
 assert.ok((await page.locator('#app').innerText()).includes('DEMO_DONE'));
 await page.getByRole('button',{name:'Sair da conta',exact:true}).click();
 await page.locator('input[name=email]').fill('comprador@demo.local');await page.locator('input[name=password]').fill('Demo!Finance2026');
 await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.getByRole('heading',{name:'Visão geral'}).waitFor();
 assert.equal(await page.locator('nav').getByRole('button',{name:'Cadastros',exact:true}).count(),0);
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.getByRole('button',{name:'Abrir menu'}).click();
 await page.locator('nav').getByRole('button',{name:'Contratos',exact:true}).click();
 await page.getByRole('button',{name:'Detalhes',exact:true}).first().click();
 await page.getByRole('button',{name:'Registrar meu aceite',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.modal')?.innerText.includes('Aceite comprador:')&&!document.querySelector('.modal')?.innerText.includes('Aceite comprador: —'));
 assert.deepEqual(errors,[]);
 console.log('UI desktop/mobile: fluxo passou');
}finally{await browser.close()}
