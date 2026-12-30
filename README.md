# Gestão Financeira 4.0 RC — candidato de entrega, ainda não homologado

Aplicação multiplataforma web instalável (PWA), com cliente responsivo, servidor Node.js 24, banco local/central SQLite, login, contratos persistentes, cobrança, relatórios e integração Asaas Sandbox e Produção controlada. Não há dependências externas de execução. A produção fica desabilitada por padrão e depende de configuração explícita, conta real aprovada e aceite das partes. A homologação real ainda não foi concluída. Consulte PRIMEIRO_TESTE_REAL.md antes de configurar.

## Teste real (Produção)
Acesse PRIMEIRO_TESTE_REAL.md para instruções do piloto de conta única e do perfil split. Consulte também ENTREGA_PROFISSIONAL.md e native/README.md. Não reutilize credenciais nem banco de Sandbox.

## 1. Rodar no Windows agora
1. Instale Node.js 24 LTS ou superior em https://nodejs.org/.
2. Extraia o ZIP para uma pasta (ex.: C:\\GESTAO_FINANCEIRA).
3. Execute `INICIAR_WINDOWS.cmd`. Mantenha o terminal aberto.
4. Abra http://127.0.0.1:8080 no navegador.

Sem arquivo .env, inicia em **demo**, apenas loopback, com banco `data/demo.sqlite`. No primeiro acesso, são criadas três contas fictícias:
| Perfil | E-mail | Senha (somente demo local) |
|---|---|---|
| Gestor | admin@demo.local | Demo!Finance2026 |
| Vendedor | vendedor@demo.local | Demo!Finance2026 |
| Comprador | comprador@demo.local | Demo!Finance2026 |

O exemplo traz contrato de R$30.000 em 30 parcelas. Caso utilize credenciais próprias no .env, não são criadas contas fictícias. Alterar ADMIN_PASSWORD após a criação do banco não muda a senha cadastrada; utilize Configurações da conta ou processo administrativo de recuperação. Não use as credenciais de demo fora do loopback. Em testes, use apenas dados fictícios e contatos autorizados.

**Testes de código:** abra `TESTAR_WINDOWS.cmd` ou execute `npm test`.  
**Teste de interface opcional:** em um banco demo novo, instale Playwright localmente com `npm install --no-save playwright` e `npx playwright install chromium`, mantenha npm start aberto, execute `npm run test:ui`. O script modifica o banco de teste; não o utilize em produção. Não foi executado aqui porque o Chromium do executor não possuía o binário necessário.

## 2. Teste funcional guiado
1. Gestor: verifique os cadastros e abra Contratos → Detalhes.
2. Verifique quantidade, valor, datas e PDF via Imprimir / salvar PDF.
3. Clique em Emitir parcelas (simulação); deve retornar 30/30.
4. Clique em Enviar ao portal do comprador. O comprador recebe notificação interna, com as 30 parcelas disponíveis.
5. Abra a primeira parcela e simule pagamento Pix. O estado muda para Pago. No demo, R$1.000 pagos geram R$970 vendedor e R$30 gestora (sem taxas).
6. Clique em Simular repasse. Confira DEMO_DONE no relatório. Repetir o evento não aumenta o total.
7. Saia e entre no perfil comprador: veja contrato, cobrança e notificação; registre aceite interno. Não deve ter acesso à administração.
8. Entre no perfil vendedor e registre o aceite. Crie um novo contrato com comprador já cadastrado. O gestor cadastra contas de compradores/vendedores.
9. Reinicie o servidor. Confirme que os registros permanecem disponíveis. Exporte CSV no relatório.
10. Teste com janela estreita e em dispositivos reais após publicar seu ambiente HTTPS.

## 3. Ativar integração Asaas Sandbox (sem dinheiro real)
**Ainda não foi homologada com uma conta Sandbox real.** Os endpoints, conectores e webhooks estão implementados; os testes automatizados utilizam um provedor substituto. Faça a validação ponta a ponta na sua conta.

1. Crie conta de teste em https://sandbox.asaas.com/. Habilite o split na conta emissora conforme a documentação. Crie ou vincule uma conta/carteira Sandbox do vendedor no provedor; o vendedor deve ter walletId válido. O cadastro automático de subcontas não foi implementado, pois exige dados e aprovação do provedor.
2. Copie .env.example para .env. Preencha ADMIN_EMAIL, ADMIN_PASSWORD, ASAAS_SANDBOX_KEY e ASAAS_WEBHOOK_TOKEN (32 a 255 caracteres, aleatório, sem espaços, distinto da API Key). Use `APP_MODE=sandbox` e DB_PATH diferente do demo.
3. Se quiser testar transferência via Pix para banco externo, configure ASAAS_SELLER_KEYS_JSON como JSON de walletId → API key Sandbox da conta do vendedor, exclusivamente no .env. Exemplo de formato: `{"wallet-id-teste":"chave-sandbox-do-vendedor"}`. Nunca coloque chaves em app.js, na interface, no chat ou no GitHub. Confirme permissões de cobrança, leitura de split e transferência no provedor.
4. Inicie novamente. Cadastre comprador com CPF/CNPJ de teste válido, e-mail e celular de teste autorizado e vendedor com walletId de teste, chave Pix e tipo. O envio externo por e-mail/SMS depende das configurações do comprador no Asaas; habilite a opção de notificações do provedor apenas para contatos autorizados. O portal interno funciona independentemente. Não utilize dados reais de terceiros.
5. Crie contrato. Emita as cobranças (o app trabalha em lotes de cinco para permitir retomada sem duplicar parcelas). Cada referência é única. Abra o boleto e Pix da parcela. O provedor deve disponibilizar URL da fatura, boleto e QR Code quando o Pix estiver habilitado. Se o provedor não retornar o QR Code, revise a configuração Asaas.
6. Exponha o servidor via HTTPS (ver seção VPS) e configure na conta emissora um Webhook na URL `https://SEU_DOMINIO/api/webhooks/asaas`. Use o mesmo authToken do .env, enviado pelo header asaas-access-token. Ative os eventos relevantes: PAYMENT_CREATED, PAYMENT_UPDATED, PAYMENT_CONFIRMED, PAYMENT_RECEIVED, PAYMENT_OVERDUE, PAYMENT_REFUNDED, PAYMENT_REFUND_IN_PROGRESS, PAYMENT_CHARGEBACK_REQUESTED, PAYMENT_SPLIT_DONE, PAYMENT_SPLIT_CANCELLED, PAYMENT_SPLIT_DIVERGENCE_BLOCK. Configure também webhooks de transferência na subconta vendedora no mesmo endpoint, com mesmo token: TRANSFER_DONE, TRANSFER_FAILED, TRANSFER_CANCELLED e demais estados disponíveis. Utilize a nomenclatura oferecida pelo painel.
7. Confirme pagamento de teste no Sandbox. Webhook autenticado grava evento em fila SQLite, responde, busca estado canônico e atualiza a cobrança. A fila possui idempotência, tentativas e tela de auditoria. Verifique notificações. Se necessário, clique em Conciliar no provedor na parcela.
8. Aguarde o recebimento e split liquidado. A gestora cria a cobrança e a carteira do vendedor recebe 97% do líquido, a gestora retém o restante. O app verifica o split recebido na conta do vendedor antes da transferência. Clique em Solicitar repasse Sandbox (modo manual padrão). Quando a transferência concluir, webhook ou botão Conciliar repasse deve registrar DONE. A taxa e o valor efetivamente recebido precisam ser verificados no provedor.
9. Após confirmar o fluxo manual, pode testar `ASAAS_AUTOMATIC_PAYOUT=true`. O processador solicita a transferência apenas depois de confirmar recebimento e split liquidado, com destino cadastrado, chave e valor verificados. Uma resposta de emissão/transferência incerta é bloqueada para revisão; não execute novamente sem reconciliar.
10. Teste cancelamento/estorno, falha, webhook duplicado e recuperação do servidor. Estornos e disputas marcam revisão; reversão de valores já transferidos exige procedimento financeiro e jurídico próprio.

### Diferenças e decisões que exigem aceite do cliente
- O anúncio descreve o vendedor como sacado enquanto o comprador paga. Nesta implementação, comprador = pagador (cliente da cobrança) e vendedor = recebedor do split. O nome formal no boleto deve ser validado com o provedor; não altera arbitrariamente o sacado.
- O Asaas realiza split em carteiras Asaas, sobre **valor líquido** depois das tarifas. O repasse externo é uma segunda operação via Pix da conta vendedora, não depósito direto da cobrança. É necessário confirmar a titularidade, autorização, custos e prazo. Não é garantido que o vendedor receba 97% do bruto nem que taxas externas sejam zero.
- Modelo contratual é um documento preliminar, com partes, objeto, total e calendário persistidos e aceite interno por perfil; não equivale a assinatura eletrônica qualificada nem substitui revisão jurídica.
- Notificações internas são persistidas e atualizadas com polling. Alertas do navegador dependem de permissão e app aberto; push em background e entrega por serviços próprios de e-mail/SMS não estão implementados. Notificações bancárias externas podem ser configuradas no Asaas.
- não há APK, IPA ou EXE nativo assinado. O aplicativo é PWA instalável. O usuário consegue testar no Windows por browser. Android/iOS precisam de acesso ao mesmo backend HTTPS para utilizar registros centralizados. Publicar lojas, binários nativos e dispositivos físicos requer etapa separada.
- A implementação tem login por perfil, cookies HttpOnly, scrypt com salt, controle de acesso, CSRF e auditoria. Antes de produção ainda são necessários testes reais do provedor, testes de carga, segurança independente, backup/restauração, política LGPD, monitoramento, credenciamento, homologação de notificações/repasse e aprovação do contrato. Esta versão inclui modo Produção controlado; a ativação depende de todos os pré-requisitos descritos em PRIMEIRO_TESTE_REAL.md.

## 4. Publicar ambiente de homologação em VPS (opcional)
Inclui Dockerfile, compose.yaml e Caddyfile. Instale Docker + Compose em VPS, aponte DNS do domínio ao IP, permita portas 80/443. Crie .env com APP_MODE=sandbox, credenciais TESTE, ADMIN_EMAIL e senha própria, DOMAIN, ACME_EMAIL e APP_PUBLIC_ORIGIN=https://DOMINIO (sem barra final). Configure webhooks. Execute:
```sh
docker compose up -d --build
docker compose logs -f financeiro
```
O Caddy provisiona TLS se DNS, portas e certificado estiverem corretos. Um único processo Node grava em volume SQLite. Não escale horizontalmente sem migrar DB/filas/travas. Faça backup consistente do SQLite usando uma ferramenta apropriada ou cópia com o servidor parado; não publique arquivos de banco. Configuração Docker fornecida, não implantada/validada em VPS neste ambiente.

### Instalar PWA
- Windows: no Edge/Chrome, abra a URL e use a opção Instalar aplicativo do navegador.
- Android: no Chrome, abra a URL HTTPS e use Instalar aplicativo ou Adicionar à tela inicial.
- iOS: no Safari, Compartilhar → Adicionar à Tela de Início.
- Todos devem acessar a mesma URL; API e login continuam no servidor. Sem internet, os dados financeiros não ficam disponíveis; API não é armazenada em cache.
- O acesso http://127.0.0.1:8080 é somente para aquele computador, não para celulares.

## 5. GitHub
Crie um repositório privado vazio no seu GitHub. Na pasta extraída:
```sh
git init
git add .
git commit -m "Gestao Financeira 3.0 - producao controlada"
git branch -M main
git remote add origin https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git
git push -u origin main
```
O .gitignore exclui .env, dados e dependências. Confira `git status` e nunca envie tokens. A publicação do GitHub e a implantação não foram efetuadas em uma conta sua.

## 6. Estrutura
- dist: interface PWA e modelo matemático.
- server/store.mjs: persistência e sessões SQLite.
- server/domain.mjs: validação e regras de acesso, contratos, parcelas.
- server/service.mjs: emissão, conciliação, split, fila e repasse.
- server/provider.mjs: adaptador HTTPS com endpoints separados de Sandbox e Produção.
- server/http.mjs: APIs e entrega do frontend.
- serve.mjs: configuração e start.
- tests: testes automatizados e roteiro Playwright opcional.
- Dockerfile/compose/Caddy: implantação HTTPS.
- .env.example: configuração, sem credenciais.

## 7. Referências de integração
- https://docs.asaas.com/docs/sandbox
- https://docs.asaas.com/reference/criar-nova-cobranca
- https://docs.asaas.com/reference/obter-qr-code-para-pagamentos-via-pix
- https://docs.asaas.com/docs/split-de-pagamentos
- https://docs.asaas.com/reference/listar-splits-recebidos
- https://docs.asaas.com/reference/transferir-para-conta-de-outra-instituicao-ou-chave-pix
- https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook

## Clientes instaláveis, segurança e privacidade
Veja native/README.md, ENTREGA_PROFISSIONAL.md e REVISAO_SEGURANCA.md. São componentes de candidato de entrega; as builds nativas, auditoria externa e implantação ainda precisam ocorrer.
