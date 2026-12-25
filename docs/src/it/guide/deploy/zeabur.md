---
title: Migrazione da Zeabur
icon: zeabur
---

::: warning Esegui il backup e migra il prima possibile

Secondo [l'annuncio di Zeabur](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims), la piattaforma ospitata chiuderà il 31 dicembre 2026 e i dati dei servizi saranno eliminati. I server dedicati noleggiati possono essere eliminati prima, alla scadenza. I servizi dei cluster condivisi sono sospesi dal 1º dicembre e possono essere riattivati manualmente per il backup, finché disponibili. Migra ora invece di creare una nuova distribuzione.

:::

<!-- more -->

## Migrare un'istanza Waline esistente

1. Verifica lo stato dei servizi e del database, le scadenze e la versione di Waline. Salva un backup fuori da Zeabur (per MongoDB, vedi [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) e [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)); verifica la connessione a un database esterno.
2. Distribuisci la stessa versione di Waline su un'altra [piattaforma](./) o sul [tuo server](./vps.md). Collega il database esistente o ripristina il backup, riconfigura le variabili d'ambiente e gli indirizzi interni. Proteggi i backup e rinnova le credenziali conservate in Zeabur secondo il [rapporto di sicurezza](https://zeabur.com/blogs/october-2026-security-incident/). Modificare la chiave di firma JWT richiede un nuovo accesso.
3. Verifica commenti, risposte, utenti e contatori. Prova l'accesso amministrativo, la pubblicazione e le notifiche. Prima del passaggio, interrompi le scritture sulla vecchia istanza e sincronizza le ultime modifiche.
4. Punta il tuo dominio al nuovo servizio. Se usi `*.zeabur.app`, aggiorna `serverURL` del client e i callback OAuth. Rimuovi il vecchio servizio solo dopo aver verificato quello nuovo.

Per i dettagli consulta la [guida alla migrazione di Zeabur](https://zeabur.com/en-US/blogs/migrate-from-zeabur).
