---
title: Anotações
icon: format
order: 9
---

Os leitores podem selecionar texto ou código e clicar em **Comentar seleção**. As anotações também aparecem na lista de comentários do artigo e usam as mesmas configurações de login, respostas e moderação.

<!-- more -->

## Ativar as anotações

As anotações vêm desativadas por padrão. Atualize `@waline/client` e inicialize o plugin depois que os dois contêineres forem montados. Aponte `root` para o corpo do artigo e `el` para um contêiner separado de comentários.

```js
import { init } from '@waline/client';
import { annotation } from '@waline/client/annotation';
import '@waline/client/style';

const waline = init({
  el: '#waline',
  serverURL: 'https://comments.example.com',
  annotation: annotation({
    root: '.article-content',
    exclude: ['.katex', '.mermaid'],
    images: false,
    display: 'badge',
    storage: 'auto',
  }),
});
```

| Opção     | Padrão      | Descrição                                                                                                                                                                         |
| --------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`    | Obrigatório | Seletor CSS ou `HTMLElement` do corpo do artigo.                                                                                                                                  |
| `exclude` | `[]`        | Seletores CSS adicionais a ignorar. O plugin já ignora o Waline, formulários e scripts.                                                                                           |
| `images`  | `false`     | Com `true`, é possível comentar imagens fora de links que o plugin consiga identificar de forma única.                                                                            |
| `display` | `'badge'`   | Exibe o total de comentários, incluindo respostas, no canto superior direito do trecho destacado. Use `'popover'` para ocultar o contador e abrir a discussão clicando no trecho. |
| `storage` | `'auto'`    | Escolha `'auto'`, `'native'` ou `'markdown'` conforme descrito abaixo.                                                                                                            |

::: warning Ative as anotações apenas em conteúdo público

Ao publicar, o Waline salva a seleção e o texto ao redor. O limite é de 1.000 unidades de código UTF-16 para a seleção e 32 de cada lado. Para imagens, são salvos o URL completo e o texto alternativo (`alt`). Os leitores podem acessar esses dados quando o comentário se torna público. Use `exclude` para excluir conteúdo privado e imagens com credenciais temporárias no URL.

:::

## Armazenamento e atualização

Atualize o servidor para usar o armazenamento nativo. O Waline salva a âncora no campo `anchor` do comentário principal. O cliente carrega as âncoras por caminho do artigo, uma página por vez. Assim, os destaques aparecem antes que o leitor chegue à página de comentários correspondente. Ao abrir um destaque, `GET /api/comment?path=/article&ids=101,102,103` busca os comentários principais que faltam e suas respostas visíveis, com até 100 IDs por solicitação.

- **MySQL, TiDB, PostgreSQL e SQLite** já incluem a coluna nos novos scripts de inicialização. Se ela faltar em um banco existente, ajuste o prefixo da tabela e execute `ALTER TABLE wl_Comment ADD COLUMN anchor TEXT;` uma vez.
- **Cloudflare D1** requer que você aplique com o Wrangler as migrações pendentes em `@waline/worker/migrations`, incluindo `0003_comment_anchor.sql`.
- **MongoDB, CloudBase, LeanCloud e GitHub CSV** exigem apenas a atualização do servidor.

`'native'` exige a API de âncoras. O modo `'auto'` tenta primeiro o armazenamento nativo e só muda para Markdown quando um servidor antigo retorna com sucesso uma lista comum de comentários. Erros de rede ou do banco de dados não causam essa mudança.

Se um servidor antigo rejeitar as solicitações de âncoras, defina `storage` como `'markdown'`. Esse modo incorpora a âncora no link de uma citação Markdown no início do comentário e carrega em páginas todos os comentários visíveis do artigo. Isso pode gerar muitas solicitações. A atualização do servidor mantém as citações antigas. Continue usando `'markdown'` para localizar todos os destaques anteriores.

## Ler e gerenciar discussões

Clique no destaque ou no contador de comentários para ver todas as discussões do trecho. Use o campo no topo do painel para iniciar outra discussão sem selecionar o texto novamente. Clique em **Responder** para participar de uma conversa. É possível escrever no painel e na seção principal de comentários ao mesmo tempo. Cada um mantém seu próprio rascunho.

Com o painel aberto, selecione outro trecho e clique em **Comentar seleção** para ver as discussões desse trecho.

Use as abas para alternar entre trechos parcialmente sobrepostos. No celular, o painel aparece na parte inferior da tela. Copie o **Link para a discussão** para compartilhar um endereço que termina em `#waline-annotation-<objectId>`.

Após uma edição, o plugin usa o trecho original e seu contexto para localizar o texto. Se não houver uma correspondência clara, a citação permanece na lista de comentários. Com o armazenamento nativo, o autor ou um administrador pode fazer login, abrir a discussão, clicar em **Vincular novamente**, selecionar o novo local e confirmar.

## Aplicações de página única

Depois que o novo artigo for montado, chame `waline?.update({ path: window.location.pathname })`. Se o elemento DOM passado em `root` tiver sido substituído, passe na mesma chamada uma configuração `annotation` que aponte para o novo elemento. Ao desmontar o componente, chame `waline?.destroy()` para remover os destaques e os ouvintes de eventos.
