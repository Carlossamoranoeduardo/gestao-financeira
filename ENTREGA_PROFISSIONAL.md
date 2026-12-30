# Gates de entrega — Gestão Financeira 4.0 RC
Estado: código candidato; não entregar como produto homologado até finalizar todos os gates.
## G1 — Contrato e banco (cliente)
- [ ] Cliente confirma a interpretação do sacado: comprador é devedor/pagador; vendedor é beneficiário econômico. Se deseja vendedor como sacado, solicitar esclarecimento formal com o provedor antes de emitir.
- [ ] Cliente entrega modelo oficial do contrato, condições e critérios de assinatura/aceite. Modelo atual é preliminar e não equivale a assinatura qualificada.
- [ ] Cliente confirma que percentuais são líquidos após taxas (Asaas), ou negocia regra diferente no contrato.
- [ ] Conta gestora real aprovada, chave real com escopo de cobrança e conta vendedora distinta autorizada (wallet ID).
- [ ] Homologar conta única com venda real autorizada e boleto piloto R$10,00, verificando beneficiário, pagamento e líquido. Não simular pagamento em ambiente de produção.
- [ ] QR Pix (caso conta aprovada e recurso habilitado), pagamento, notificação externa do Asaas e conciliação reais.
- [ ] Split real: 97%/3% do líquido com duas contas, recebimento e estorno conforme regras de operação.
- [ ] Repasse via Pix para conta de destino do vendedor: titularidade validada, destino em allowlist, permissão de saque do vendedor, tarifas, recebido e sem duplicação. Primeiro manual, automático apenas depois.
## G2 — Infraestrutura (a contratar)
- [ ] VPS, domínio, organização/controlador, canal de privacidade e responsáveis definidos.
- [ ] Docker Compose com apenas Caddy acessível externamente (portas 80/443); SSH/VPS restrito; volume de banco dedicado e criptografado pelo operador, firewall, backup independente.
- [ ] Configurar arquivo .env fora de Git, com APP_PUBLIC_ORIGIN=https://DOMINIO, DOMAIN=DOMINIO, ACME_EMAIL, DB_PATH=/app/data/production-split.sqlite, PRIVACY_CONTROLLER_NAME e PRIVACY_CONTACT.
- [ ] TLS válido, monitoramento de uptime, espaço, status do webhook e reconciliação. Subir com docker compose up -d --build, olhar logs, verificar https://DOMINIO/api/health.
- [ ] Configurar autenticação de webhook no painel da conta emissora, URL https://DOMINIO/api/webhooks/asaas, token exclusivo, eventos PAYMENT_*, PAYMENT_SPLIT_* pertinentes; webhooks de transferência na conta vendedora. Validar recebimento efetivo e reprocessamento. Não publicar segredos.
- [ ] Backup criptografado, armazenamento externo, retenção e recuperação testadas no ambiente implantado.
## G3 — Aplicativos
- [ ] Definir domínio HTTPS confiável e escolher identificadores de app aprovados pelo cliente.
- [ ] GitHub privado com código, CI de testes e build nativa manual. Rodar workflow com URL final. Android release assinado (conta Google/keystore cliente); Windows assinatura e opcional MSIX; iOS exige Mac/Xcode, conta Apple Developer, assinatura e distribuição por TestFlight/App Store conforme contrato.
- [ ] Testar nos aparelhos Windows, Android e iOS reais: login, aceites, contrato e impressão, boleto/Pix externo, exportação, logout, alertas, retomada e rede indisponível.
- [ ] Publicar as versões distribuíveis assinadas ou instalar conforme aprovação do cliente. Os projetos atuais não são binários assinados e os runners ainda não foram executados.
## G4 — Segurança e LGPD
- [ ] Revisão independente/pentest autorizado em ambiente controlado; sem achados críticos/altos pendentes.
- [ ] MFA, política de credenciais e recuperação, proteção contra abuso e políticas de mudança/revisão financeira avaliadas conforme riscos.
- [ ] Revisão jurídica da política de privacidade e contrato, base legal, prazo de retenção, titularidade de dados, fornecedor/suboperador, transferência internacional se aplicável e plano de incidentes/tratamento de solicitações validado pelo controlador.
- [ ] Teste de carga/desempenho, backup/restauração, perda de conexão ao provedor, estorno/chargeback, erros operacionais, atualização segura, acesso indevido e plano de contingência.
- [ ] Aceite formal do cliente com evidências reais.
