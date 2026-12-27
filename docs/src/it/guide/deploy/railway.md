---
title: Distribuzione su Railway
icon: railway
---

[Railway](https://railway.app/) è una piattaforma Serverless gratuita: possiamo distribuire Waline su Railway con facilità.

<!-- more -->

## Come distribuire

[![Deploy on Railway](https://railway.app/button.svg)](https://railway.app/new/template/UZB84v?referralCode=lizheming)

Fai clic su questo pulsante e verrai reindirizzato alla piattaforma railway.app per distribuire rapidamente. Dopo l'accesso puoi inserire il nome del tuo nuovo repository GitHub oppure usare quello predefinito, poi fai clic sul pulsante <kbd>Deploy</kbd> in basso per distribuire. Tieni presente che la parte relativa alle variabili d'ambiente non deve essere modificata.

![railway1](../../../assets/railway-1.jpg)

Dopo qualche istante verrai reindirizzato alla pagina della dashboard. Fai clic su <kbd>PostgreSQL</kbd> - <kbd>Query</kbd> e incolla il contenuto del file [waline.pgsql](https://github.com/walinejs/waline/blob/main/assets/waline.pgsql) nell'area di testo, poi fai clic sul pulsante <kbd>Run Query</kbd> in basso per inizializzare il database.

![railway2](../../../assets/railway-2.jpg)

Infine puoi fare clic su <kbd>Deployments</kbd> - <kbd>Domains</kbd> per ottenere l'URL del server. Copia l'URL del sito e inseriscilo nella configurazione `serverURL` del client. Ora puoi goderti Waline!

![railway3](../../../assets/railway-3.jpg)

## Come aggiornare

Segui i [passaggi per la migrazione npm](../../advanced/faq.md#npm) per passare a `@waline/server@3`. Registra le modifiche alle dipendenze, al lockfile e al file di ingresso nel repository, poi distribuisci nuovamente il progetto.

## Come modificare le variabili d'ambiente

Fai clic sulla scheda <kbd>Variables</kbd> per accedere alla pagina di gestione delle variabili d'ambiente. Dopo la modifica delle variabili la distribuzione avverrà automaticamente.

![railway4](../../../assets/railway-4.jpg)
