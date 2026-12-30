# Revisão técnica interna — não representa certificação, auditoria independente ou laudo de LGPD
## Implementado e testado no código
- Segredos de API apenas no servidor; modo produção explícito e base de dados separada.
- Senhas com scrypt e salt; sessões com tokens aleatórios armazenados por hash, cookies HttpOnly/SameSite, Secure com HTTPS; CSRF e Host estrito, headers CSP, limite de corpo, rate-limit login e permissões por perfil.
- Confirmação de emissão real e dupla aceitação, checagem de conta/CPF-CNPJ/carteira junto ao provedor, idempotência e bloqueio de reenvio incerto.
- Recebimento de webhooks com token e fila persistida; status financeiro reconciliado a partir do provedor.
- Repasse real exige liberação, conta vendedora distinta, pré-condições de liquidação e allowlist de chave de destino. Perfil automático opt-in requer HTTPS. Padrão seguro: ambos desabilitados.
- Dados pessoais não expostos em logs por padrão; usuários podem registrar pedidos de acesso/correção/eliminação/portabilidade, receber resposta e exportar dados próprios, sem exclusão automática de registros financeiros.
- Backup SQLite consistente usando API de backup, AES-256-GCM, autenticação do arquivo e restauração em novo arquivo com teste de integridade. Não sobrescreve backups/restaurações existentes.
- Native shells evitam armazenar chave bancária e restringem navegação para origem HTTPS; pagamento em link Asaas abre navegador. Builds ainda precisam ser feitas por plataforma.
## Backup (servidor autorizado)
Defina GF_BACKUP_PASSWORD no ambiente, não na linha de comando, no repositório ou em logs; senha longa, aleatória, guardada por organização e com recuperação controlada.
node scripts/backup.mjs backup data/production-split.sqlite backups/financeiro-AAAA-MM-DD.gfb
node scripts/backup.mjs restore backups/financeiro-AAAA-MM-DD.gfb data/restore-review.sqlite
A restauração não substitui o arquivo ativo. Confirme o ambiente, carteira, integridade e saldo antes de uma troca planejada. Armazene backup e senha separadamente e fora da VPS. O utilitário mantém snapshot temporário local apenas durante a operação; proteja volume/temp e conta do operador.
## Riscos residuais antes do go-live
MFA/gestão de acesso forte para gestores, rotação e proteção dos segredos, proteção DDoS, monitoramento e auditoria operacional/externa, análise de dependências dos clientes nativos, certificados e assinaturas, logs imutáveis fora do servidor, retenção de dados e procedimentos para solicitações e incidentes. Não foi executado pentest independente nem homologação em produção. O banco local não é criptografado pela própria aplicação em operação; requer disco/volume protegido e acesso restrito.
A LGPD demanda procedimentos, decisões e responsabilidades do controlador, não apenas recursos de código. Referência: https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-vf.pdf
