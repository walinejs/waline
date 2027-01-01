---
title: API
icon: api
---

## Migration vers Server 3 et Client 4

Mettez à jour Server ou Worker en même temps que Core, API, Client et Admin. Les réponses renvoient uniquement `id`. Remplacez `objectId` par `id` dans les options du SDK, les extensions, les hooks, les webhooks et les modèles personnalisés. Conservez la valeur initiale, chaîne ou nombre. L’identifiant de la discussion et `site_id` sont indépendants.

```diff
- { "objectId": "123", "pid": "45", "rid": "12" }
+ { "id": "123", "pid": "45", "rid": "12" }
```

Ce changement de nom ne nécessite aucune modification de la base de données. Les champs `pid`, `rid` et `user_id` restent inchangés. Les jetons de connexion et les liens vers les commentaires et annotations restent valides. Les nouvelles sauvegardes utilisent `id`. L’import accepte aussi `objectId` dans les anciennes sauvegardes et rejette les valeurs contradictoires.

Les chemins de l’API doivent commencer par `/api/`. L’administration reste accessible sous `/ui`. Vérifiez `errno` avant de lire `data`. Dans un commentaire, `time` indique le temps Unix en millisecondes. Pour répondre, envoyez `pid` et `rid` et omettez `at`. [Exemples de migration (en anglais)](/en/reference/server/api.md#migrate-http-requests)

## Commentaires

### Liste des commentaires

Récupère la liste des commentaires d'un article

```http
GET /api/comment
```

**Paramètres** :

| Paramètre | Type   | Description                                                                                                                                                                                                                  |
| --------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| path      | string | Identifiant de l'article concerné par les commentaires                                                                                                                                                                       |
| page      | number | Page de commentaires                                                                                                                                                                                                         |
| pageSize  | number | Taille de page de la liste des commentaires                                                                                                                                                                                  |
| sortBy    | string | Type de tri de la liste des commentaires : par défaut tri décroissant par date de création, vous pouvez aussi trier de façon croissante par create_time, ou de façon décroissante par nombre de « j'aime » des commentaires. |

### Nombre de commentaires

Récupère le nombre de commentaires d'un article

```http
GET /api/comment?type=count
```

**Paramètres** :

| Paramètre | Type   | Description                                                                                                            |
| --------- | ------ | ---------------------------------------------------------------------------------------------------------------------- |
| url       | string | Identifiant de l'article concerné par les commentaires ; renvoie le nombre total de commentaires du site s'il est vide |

### Commentaires récents

Récupère les commentaires récents

```http
GET /api/comment?type=recent
```

**Paramètres** :

| Paramètre | Type   | Description                     |
| --------- | ------ | ------------------------------- |
| count     | number | Nombre de commentaires renvoyés |

### Publier un commentaire

```http
POST /api/comment
```

**Paramètres** :

| Paramètre | Type            | Description                                            |
| --------- | --------------- | ------------------------------------------------------ |
| comment   | string          | Contenu du commentaire                                 |
| link      | string          | Site du commentateur                                   |
| mail      | string          | E-mail du commentateur                                 |
| nick      | string          | Pseudonyme du commentateur                             |
| pid       | string / number | Identifiant du commentaire auquel on répond            |
| rid       | string / number | Identifiant du commentaire racine d'origine            |
| ua        | string          | User agent du commentateur                             |
| url       | string          | Identifiant de l'article concerné par les commentaires |

## Statistiques de lecture

### Obtenir les statistiques de lecture

Récupère le nombre de lectures correspondant à un article ou à plusieurs articles.

```http
GET /api/thread?type=time
```

**Paramètres** :

| Paramètre | Type   | Description                                                                                                            |
| --------- | ------ | ---------------------------------------------------------------------------------------------------------------------- |
| path      | string | Identifiant de l'article concerné par les commentaires ; plusieurs identifiants doivent être séparés par des virgules. |

### Mettre à jour les statistiques de lecture

Met à jour le nombre de lectures d'un article.

```http
POST /api/thread?type=time
```

**Paramètres** :

| Paramètre | Type   | Description                                            |
| --------- | ------ | ------------------------------------------------------ |
| path      | string | Identifiant de l'article concerné par les commentaires |
