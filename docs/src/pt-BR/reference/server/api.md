---
title: API
icon: api
---

## Atualização para Server 3 e Client 4

Atualize o Server ou Worker junto com Core, API, Client e Admin. As respostas retornam apenas `id`. Substitua `objectId` por `id` nas opções do SDK, nos plugins, hooks, webhooks e modelos personalizados. Preserve o valor original, seja texto ou número. O identificador da discussão e `site_id` são independentes.

```diff
- { "objectId": "123", "pid": "45", "rid": "12" }
+ { "id": "123", "pid": "45", "rid": "12" }
```

A mudança de nome dispensa alterações no banco de dados. `pid`, `rid` e `user_id` permanecem iguais. Os tokens de acesso e os links para comentários e anotações continuam válidos. Os novos backups usam `id`. A importação também aceita `objectId` de backups antigos e rejeita valores conflitantes.

Os caminhos da API devem começar com `/api/`. O painel de administração continua em `/ui`. Verifique `errno` antes de ler `data`. Nos comentários, `time` indica o tempo Unix em milissegundos. Para responder, envie `pid` e `rid` e omita `at`. [Exemplos de migração (em inglês)](/en/reference/server/api.md#migrate-http-requests)

## Comentário

### Lista de comentários

Obter a lista de comentários de um artigo

```http
GET /api/comment
```

**Parâmetros**:

| Parâmetro | Tipo   | Descrição                                                                                                                                                                                                                  |
| --------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| path      | string | ID do artigo para o comentário                                                                                                                                                                                             |
| page      | number | Página de comentários                                                                                                                                                                                                      |
| pageSize  | number | Tamanho da página da lista de comentários                                                                                                                                                                                  |
| sortBy    | string | Tipo de ordenação da lista de comentários. Por padrão, ordena de forma decrescente pela data de criação; você também pode ordenar de forma crescente por create_time ou de forma decrescente pelas curtidas do comentário. |

### Contagem de comentários

Obter a contagem de comentários de um artigo

```http
GET /api/comment?type=count
```

**Parâmetros**:

| Parâmetro | Tipo   | Descrição                                                           |
| --------- | ------ | ------------------------------------------------------------------- |
| url       | string | ID do artigo para o comentário; retorna a contagem do site se vazio |

### Comentário recente

Obter comentários recentes

```http
GET /api/comment?type=recent
```

**Parâmetros**:

| Parâmetro | Tipo   | Descrição                 |
| --------- | ------ | ------------------------- |
| count     | number | Quantidade de comentários |

### Enviar comentário

```http
POST /api/comment
```

**Parâmetros**:

| Parâmetro | Tipo            | Descrição                                    |
| --------- | --------------- | -------------------------------------------- |
| comment   | string          | conteúdo do comentário                       |
| link      | string          | site do usuário que comenta                  |
| mail      | string          | e-mail do usuário que comenta                |
| nick      | string          | apelido do usuário que comenta               |
| pid       | string / number | ID do comentário ao qual esta é uma resposta |
| rid       | string / number | ID do comentário raiz ao qual pertence       |
| ua        | string          | user agent do usuário que comenta            |
| url       | string          | ID do artigo para o comentário               |

## Estatísticas de leitura

### Obter estatísticas de leitura

Obtém o número de leituras correspondente a um artigo ou a vários artigos.

```http
GET /api/thread?type=time
```

**Parâmetros**:

| Parâmetro | Tipo   | Descrição                                                                    |
| --------- | ------ | ---------------------------------------------------------------------------- |
| path      | string | ID do artigo para o comentário; vários IDs devem ser separados por vírgulas. |

### Atualizar estatísticas de leitura

Atualiza a contagem de leituras de um artigo.

```http
POST /api/thread?type=time
```

**Parâmetros**:

| Parâmetro | Tipo   | Descrição                      |
| --------- | ------ | ------------------------------ |
| path      | string | ID do artigo para o comentário |
