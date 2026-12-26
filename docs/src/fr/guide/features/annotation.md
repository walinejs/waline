---
title: Annotations
icon: format
order: 9
---

Les lecteurs peuvent sélectionner du texte ou du code et cliquer sur **Commenter la sélection**. Les annotations figurent aussi dans les commentaires de l’article et suivent les mêmes règles de connexion, de réponse et de modération.

<!-- more -->

## Activer les annotations

Les annotations sont désactivées par défaut. Mettez `@waline/client` à jour et initialisez le module une fois les deux conteneurs montés. Faites pointer `root` vers le corps de l’article et `el` vers un conteneur distinct pour les commentaires.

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

| Option    | Valeur par défaut | Description                                                                                                                                                                                     |
| --------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`    | Obligatoire       | Sélecteur CSS ou `HTMLElement` du corps de l’article.                                                                                                                                           |
| `exclude` | `[]`              | Sélecteurs CSS supplémentaires à ignorer. Waline, les formulaires et les scripts sont déjà exclus.                                                                                              |
| `images`  | `false`           | Avec `true`, les lecteurs peuvent commenter les images identifiables sans ambiguïté en dehors des liens.                                                                                        |
| `display` | `'badge'`         | Un compteur en haut à droite du passage surligné indique le nombre de commentaires, réponses comprises. Avec `'popover'`, le compteur est masqué et un clic sur le passage ouvre la discussion. |
| `storage` | `'auto'`          | Choisissez `'auto'`, `'native'` ou `'markdown'` selon les indications ci-dessous.                                                                                                               |

::: warning Réservez les annotations aux contenus publics

La publication enregistre la sélection et son contexte. La limite est de 1 000 unités de code UTF-16 pour la sélection et de 32 de chaque côté. Pour une image, Waline conserve son URL complète et son texte alternatif (`alt`). Ces données sont accessibles aux lecteurs dès que le commentaire est public. Utilisez `exclude` pour exclure les contenus privés et les images dont l’URL contient des identifiants d’accès temporaires.

:::

## Stockage et mise à niveau

Mettez le serveur à jour pour utiliser le stockage natif. Waline conserve l’ancre dans le champ `anchor` du commentaire initial. Le client charge les ancres par pages pour le chemin de l’article. Les passages sont donc surlignés avant même que le lecteur atteigne la page de commentaires correspondante. À l’ouverture, `GET /api/comment?path=/article&ids=101,102,103` récupère les commentaires initiaux manquants et leurs réponses visibles, dans la limite de 100 identifiants par requête.

- **MySQL, TiDB, PostgreSQL et SQLite** incluent la colonne dans les nouveaux scripts d’initialisation. Si elle manque dans une base existante, adaptez le préfixe de table et exécutez `ALTER TABLE wl_comment ADD COLUMN anchor TEXT;` une seule fois.
- **Cloudflare D1** nécessite l’application des migrations en attente dans `@waline/worker/migrations`, dont `0003_comment_anchor.sql`, avec Wrangler.
- **MongoDB, CloudBase, LeanCloud et GitHub CSV** nécessitent uniquement une mise à jour du serveur.

`'native'` requiert l’API des ancres. Le mode `'auto'` essaie le stockage natif et passe à Markdown uniquement si un ancien serveur renvoie correctement une liste ordinaire de commentaires. Les erreurs réseau ou de base de données ne déclenchent pas ce changement.

Si un ancien serveur refuse les requêtes d’ancres, réglez `storage` sur `'markdown'`. Ce mode insère l’ancre dans le lien d’une citation Markdown en début de commentaire et charge par pages tous les commentaires visibles de l’article. Cela peut multiplier les requêtes. Une mise à jour du serveur laisse les anciennes citations intactes. Conservez `'markdown'` pour retrouver tous les anciens surlignages.

## Consulter et gérer les discussions

Cliquez sur un passage surligné ou son compteur pour voir toutes les discussions associées. Le champ en haut du panneau permet d’en lancer une sans refaire la sélection. Cliquez sur **Répondre** pour rejoindre un fil. Vous pouvez écrire simultanément dans le panneau et dans la zone de commentaires principale. Chaque zone conserve son brouillon.

Lorsque le panneau est ouvert, sélectionnez un autre passage et cliquez sur **Commenter la sélection** pour afficher les discussions de ce passage.

Les onglets permettent de passer d’un passage à l’autre lorsque les sélections se chevauchent. Sur mobile, le panneau s’ouvre en bas de l’écran. Copiez le **Lien vers la discussion** pour partager une URL se terminant par `#waline-annotation-<objectId>`.

Après une modification, le module retrouve le passage grâce au texte d’origine et à son contexte. Sans correspondance unique, la citation reste dans la liste des commentaires. En stockage natif, l’auteur ou un administrateur connecté peut ouvrir la discussion, cliquer sur **Rattacher**, sélectionner un nouvel emplacement et confirmer.

## Applications monopages

Une fois le nouvel article monté, appelez `waline?.update({ path: window.location.pathname })`. Si l’élément DOM passé à `root` a été remplacé, fournissez dans le même appel une configuration `annotation` qui cible le nouvel élément. Au démontage, appelez `waline?.destroy()` pour supprimer les surlignages et les écouteurs d’événements.
