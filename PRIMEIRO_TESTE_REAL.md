# Gestão Financeira 4.0 RC — primeiro boleto real

## 1. Prepare o Asaas de produção
O painel https://www.asaas.com/ é distinto de https://sandbox.asaas.com/.
A conta Sandbox, o walletId, os clientes, boletos e as chaves de teste não migram automaticamente.
Use a conta real aprovada do vendedor para testar uma venda própria (perfil single).
Conclua o cadastro real e verifique a disponibilidade de boleto e Pix.
Em Integrações, gere uma chave API real com leitura de dados da conta, leitura/escrita de clientes, leitura/escrita de cobranças. Não autorize saques na chave emissora para o piloto de conta única.
O Pix exige habilitação do provedor e chave de recebimento. A aplicação não contorna bloqueios cadastrais, limites ou indisponibilidades.

## 2. Configure somente no seu computador
Extraia o ZIP em uma nova pasta. Não sobrescreva a antiga.
Execute CONFIGURAR_PRODUCAO.cmd. Ele cria .env a partir do modelo, gera um token webhook aleatório e abre o Bloco de Notas.
Preencha ADMIN_EMAIL, ADMIN_PASSWORD (forte, 12 caracteres ou mais), ASAAS_PRODUCTION_KEY e ASAAS_PRODUCTION_OWNER_DOCUMENT (CPF/CNPJ do titular).
Não copie a chave para chat, GitHub ou navegador.
Mantenha ASAAS_PRODUCTION_BILLING=single e DB_PATH=data/production-single.sqlite para esse primeiro teste.
Confira tudo e altere ASAAS_ENABLE_REAL_CHARGES=NO para YES somente quando quiser emitir cobranças reais.
Salve. Execute TESTAR_WINDOWS.cmd para repetir os testes automatizados (nenhuma API real será chamada nessa suíte).
Execute INICIAR_PRODUCAO.cmd. Entre em http://127.0.0.1:8080 com o administrador do .env.
Em Configurações > Verificar conta Asaas, confira APPROVED. Se não estiver aprovado, regularize a situação no painel Asaas.
O programa verifica também a identidade comercial usando os dados retornados pelo provedor. Se a API não retornar o CPF/CNPJ, não emite.

## 3. Emitir uma cobrança de R$10 pela interface
1. Cadastros > Novo cadastro: Vendedor = titular da conta real. Nome e CPF/CNPJ corretos, e-mail de login próprio/diferente do gestor, senha inicial forte. Wallet ID opcional no modo single.
2. Cadastros > Novo cadastro: Comprador = pessoa que realmente comprou e autorizou a cobrança. Use dados reais corretos do pagador e contatos autorizados. Não use CPFs fictícios em produção.
3. Contratos > Novo contrato. Indique vendedor, comprador, objeto/condições da venda real, valor total 10.00, 1 parcela, vencimento futuro válido.
4. Entre com a conta do vendedor e do comprador, abra o contrato e clique em Registrar meu aceite em cada perfil. Não aceite em nome de outra pessoa sem autorização. O aceite interno não é assinatura qualificada.
5. Entre como gestor. Contratos > Detalhes > Emitir boletos reais. Confira total, pagador, vencimentos, modo real e confirme apenas se corretos.
6. Enviar ao portal do comprador > Cobrança > Abrir boleto / Pix. Abra a fatura/boletos e compare beneficiário, valor e vencimento no Asaas e no banco.
7. O comprador pode pagar o boleto real pelo banco, ou usar QR Code Pix, caso disponibilizado pelo Asaas.
8. Acompanhe no sistema. Clique Conciliar no provedor quando desejar; com ASAAS_LOCAL_RECONCILIATION=true, a aplicação consulta até cinco cobranças pendentes a cada dois minutos, enquanto o servidor estiver ligado.
9. Confira o estado do recebimento no painel Asaas, o líquido no app, e as tarifas. A compensação do boleto pode demorar. Consulte as taxas contratuais da sua conta. Para cancelar uma cobrança não paga, utilize o painel Asaas e confira a conciliação.

Valor escolhido pelo usuário: o campo permite valores de R$ 1 até R$ 100 milhões de total por contrato, em 1 a 60 parcelas, mas o Asaas pode impor limites próprios por cobrança e conta. Não há garantia para todo valor desse intervalo. Use valor e quantidade adequados à venda real.

## 4. Split do cliente (97%/3%)
O teste de conta única NÃO faz split. A totalidade líquida fica na conta emissora.
Para usar split, é preciso uma conta Asaas de Produção da gestora autorizada para split, uma conta Asaas real distinta e aprovada para cada vendedor, e os walletIds e chaves autorizadas correspondentes. No .env de outra instalação/banco:
- ASAAS_PRODUCTION_BILLING=split
- DB_PATH=data/production-split.sqlite
- ASAAS_PRODUCTION_SELLER_KEYS_JSON={"WALLET_REAL":"CHAVE_REAL_DA_CONTA_VENDEDORA"}
- ASAAS_PRODUCTION_PAYOUT=false (padrão)
O app verifica contas, titularidade e wallet antes de emitir e calcula 97%/3% sobre o líquido depois de taxas. A liquidação é consultada no Asaas. Não equivale a um repasse direto do valor bruto para outro banco.
A transferência externa via Pix é operação adicional. Somente após validar a titularidade/destino, permissões, tarifas, split, estornos e conciliação, pode-se habilitar ASAAS_PRODUCTION_PAYOUT=true e confirmar cada repasse manualmente. O modo automático em produção permanece desligado por padrão. Só após homologação: ASAAS_PRODUCTION_AUTOMATIC_PAYOUT=YES, ASAAS_PRODUCTION_PAYOUT=true, APP_PUBLIC_ORIGIN HTTPS e allowlist ASAAS_PRODUCTION_PAYOUT_ALLOWLIST_JSON com cada destino confirmado. Não use a automação antes da validação e aprovação expressa.
Para eventos completos (estornos, split, transferência e pagamento), configure webhook HTTPS do servidor conforme README e use um banco com backup/monitoramento. Polling local não substitui integração de webhooks completa, especialmente depois de uma cobrança estar liquidada.

## 5. O que foi validado
Testes automatizados com API substituta: endpoint real correto, emissão sem duplicação, conta única, split, validação de titular, autorização, dupla aceitação, confirmação do valor, conciliação, webhooks autenticados, bloqueio de repasse por padrão.
Nenhuma credencial de produção foi fornecida ao desenvolvedor, nem foi emitido/pago boleto real por esta versão no ambiente de desenvolvimento. A homologação financeira real, responsabilidade por taxas/estornos, testes em dispositivos, revisão jurídica/segurança/LGPD e aceite do cliente continuam necessários antes de operação comercial.
