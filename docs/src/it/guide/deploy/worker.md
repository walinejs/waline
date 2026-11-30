---
title: Distribuzione su Cloudflare Workers
icon: deploy
---

Usa il pulsante qui sotto per distribuire Waline su Cloudflare. Non occorre eseguire comandi in locale.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Accedi a Cloudflare, collega GitHub e segui le istruzioni per creare il repository e il Worker. Cloudflare crea e associa il database D1.
2. Nella pagina di distribuzione, imposta `JWT_TOKEN` su un valore segreto casuale di almeno 32 caratteri. Lascia invariato il comando predefinito e avvia la distribuzione. Se il campo non compare, aggiungi il valore dopo la distribuzione come **Secret** in **Settings → Variables and Secrets** del Worker.
3. Apri `/ui/` all’indirizzo del Worker e registra il tuo account amministratore prima di condividere l’indirizzo. Imposta `serverURL` nel [client Waline](../get-started/client.md) con l’URL di base del Worker, senza `/ui/`.
