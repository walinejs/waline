---
title: Implantação no Cloudflare Workers
icon: deploy
---

Use o botão abaixo para implantar o Waline na Cloudflare. Não é preciso executar comandos no seu computador.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Entre na Cloudflare, conecte o GitHub e siga as instruções para criar o repositório e o Worker. A Cloudflare cria e vincula o banco de dados D1.
2. Na página de implantação, defina `JWT_TOKEN` com um valor secreto aleatório de pelo menos 32 caracteres. Mantenha o comando padrão e inicie a implantação. Se o campo não aparecer, adicione o valor depois como **Secret** em **Settings → Variables and Secrets** do Worker.
3. Abra `/ui/` no endereço do Worker e cadastre sua conta de administrador antes de compartilhar o endereço. No [cliente Waline](../get-started/client.md), defina `serverURL` com a URL base do Worker, sem `/ui/`.
