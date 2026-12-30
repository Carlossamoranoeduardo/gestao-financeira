# Checklist de aceite — Gestão Financeira
Marque somente depois de constatar o resultado.

## Demonstração local
- [ ] Gestor, vendedor e comprador entram com permissões distintas.
- [ ] Contrato cadastrado, dados preservados após reiniciar e documento imprimível.
- [ ] 30 parcelas, valores somam exatamente o total.
- [ ] Envio para portal, aceite interno, pagamento simulado e notificação.
- [ ] Relatório e CSV mostram valor recebido e saldo.
- [ ] Split de demonstração: R$1.000 = R$970 vendedor + R$30 gestão.
- [ ] Repetir confirmação não gera segundo pagamento ou repasse.

## Homologação com provedor
- [ ] Credenciais Sandbox e walletId do vendedor configurados; split habilitado.
- [ ] Sacado/pagador e nome exibido no boleto aprovados pelo cliente.
- [ ] 30 boletos realmente emitidos no ambiente Sandbox e Pix QR disponível.
- [ ] Comprador autenticado consulta 30 cobranças e recebe notificação interna; se contratado, testa e-mail/SMS do provedor.
- [ ] Pagamento confirmado no painel Sandbox chega por webhook HTTPS autenticado.
- [ ] Repetição do mesmo evento não duplica lançamento.
- [ ] Split efetivamente liquidado em carteira vendedora no provedor.
- [ ] Conciliação valida valor líquido, comissão e tarifas.
- [ ] Chave Pix externa pertence ao destino aprovado; transferência Sandbox conclui e não duplica.
- [ ] Estornos, falhas/timeout, bloqueios de split, reprocessamento e restauração validados.
- [ ] Contrato padrão revisado e aprovado pelas partes; assinatura/aceite conforme exigência.
- [ ] PWA instalada/testada em Windows/Android/iOS com internet HTTPS.
- [ ] Se cliente exigir binários nativos, produzir e assinar pacotes separadamente.
- [ ] Revisão de segurança, LGPD, backups, monitoramento, aprovação operacional e autorização do provedor antes de produção.
