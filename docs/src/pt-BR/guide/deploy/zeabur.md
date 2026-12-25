---
title: Migração do Zeabur
icon: zeabur
---

::: warning Faça backup e migre o quanto antes

Segundo o [comunicado do Zeabur](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims), sua plataforma hospedada será encerrada em 31 de dezembro de 2026 e os dados dos serviços serão excluídos. Servidores dedicados alugados podem ser excluídos antes, no vencimento. Os serviços em clusters compartilhados estão suspensos desde 1º de dezembro e podem ser retomados manualmente para backup enquanto disponíveis. Migre agora em vez de criar uma nova implantação.

:::

<!-- more -->

## Migrar uma instância existente do Waline

1. Verifique o estado dos serviços e do banco de dados, os prazos e a versão do Waline. Salve uma cópia do banco fora do Zeabur (para MongoDB, consulte [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) e [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)); verifique a conexão de bancos externos.
2. Implante a mesma versão do Waline em outra [plataforma](./) ou no [seu próprio servidor](./vps.md). Conecte o banco existente ou restaure a cópia e reconfigure as variáveis de ambiente e os endereços internos. Proteja os backups e troque as credenciais armazenadas no Zeabur conforme o [relatório de segurança](https://zeabur.com/blogs/october-2026-security-incident/). Alterar a chave de assinatura JWT exige um novo login.
3. Verifique comentários, relações de respostas, usuários e contadores. Teste o login administrativo, a publicação e as notificações. Antes da troca, interrompa as gravações na instância antiga e sincronize as últimas alterações.
4. Aponte seu domínio para o novo serviço. Se usar `*.zeabur.app`, atualize o `serverURL` do cliente e os callbacks OAuth. Remova o serviço antigo somente após verificar o novo.

Consulte o [guia de migração do Zeabur](https://zeabur.com/en-US/blogs/migrate-from-zeabur) para mais detalhes.
