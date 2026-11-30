---
title: Bereitstellung auf Cloudflare Workers
icon: deploy
---

Mit der Schaltfläche unten stellst du Waline auf Cloudflare bereit. Du brauchst keine lokalen Befehle.

<!-- more -->

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/walinejs/cloudflare-starter)

1. Melde dich bei Cloudflare an, verbinde GitHub und folge den Anweisungen zum Erstellen des Repositorys und des Workers. Cloudflare erstellt die D1-Datenbank und bindet sie ein.
2. Setze auf der Bereitstellungsseite `JWT_TOKEN` auf einen zufällig erzeugten geheimen Wert mit mindestens 32 Zeichen. Lass den Standardbefehl unverändert und starte die Bereitstellung. Fehlt das Eingabefeld, füge den Wert danach unter **Settings → Variables and Secrets** des Workers als **Secret** hinzu.
3. Öffne `/ui/` unter der Worker-Adresse und registriere dein Administratorkonto, bevor du die Adresse weitergibst. Setze `serverURL` im [Waline-Client](../get-started/client.md) auf die Basis-URL des Workers, ohne `/ui/`.
