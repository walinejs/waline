---
title: Migration von Zeabur
icon: zeabur
---

::: warning Jetzt sichern und migrieren

Laut [Zeaburs Mitteilung](https://zeabur.com/en-US/blogs/migration-refunds-and-security-claims) endet die gehostete Plattform am 31. Dezember 2026; die Dienstdaten werden gelöscht. Gemietete dedizierte Server können bereits bei Vertragsablauf gelöscht werden. Dienste in gemeinsam genutzten Clustern sind seit dem 1. Dezember ausgesetzt und können, solange verfügbar, zur Datensicherung manuell gestartet werden. Migrieren Sie jetzt statt eine neue Bereitstellung anzulegen.

:::

<!-- more -->

## Bestehende Waline-Instanz migrieren

1. Prüfen Sie den Status der Dienste und Datenbank, das Ablaufdatum und die Waline-Version. Sichern Sie die Daten außerhalb von Zeabur (für MongoDB siehe [mongodump](https://www.mongodb.com/docs/database-tools/mongodump/) und [mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/)); prüfen Sie die Verbindung zu einer externen Datenbank.
2. Installieren Sie dieselbe Waline-Version auf einer anderen [Plattform](./) oder einem [eigenen Server](./vps.md). Verbinden Sie die bestehende Datenbank oder stellen Sie die Sicherung wieder her. Richten Sie Umgebungsvariablen und interne Adressen neu ein. Bewahren Sie Sicherungen sicher auf und erneuern Sie bei Zeabur gespeicherte Zugangsdaten gemäß dem [Sicherheitsbericht](https://zeabur.com/blogs/october-2026-security-incident/). Nach Änderung des JWT-Signaturschlüssels ist eine erneute Anmeldung erforderlich.
3. Prüfen Sie Kommentare, Antwortbeziehungen, Benutzer und Zähler. Testen Sie Administratoranmeldung, Kommentare und Benachrichtigungen. Stoppen Sie vor der Umstellung Schreibzugriffe auf die alte Instanz und synchronisieren Sie die letzten Änderungen.
4. Leiten Sie Ihre eigene Domain zum neuen Dienst um. Bei `*.zeabur.app` aktualisieren Sie `serverURL` des Clients und die OAuth-Callback-Konfiguration. Entfernen Sie den alten Dienst erst nach erfolgreicher Prüfung.

Weitere Informationen finden Sie im [Zeabur-Migrationsleitfaden](https://zeabur.com/en-US/blogs/migrate-from-zeabur).
