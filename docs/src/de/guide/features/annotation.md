---
title: Textstellen kommentieren
icon: format
order: 9
---

Leser können Text oder Code markieren und mit **Auswahl kommentieren** eine Diskussion beginnen. Die Beiträge erscheinen auch in der Kommentarliste des Artikels. Für Anmeldung, Antworten und Moderation gelten dieselben Einstellungen.

<!-- more -->

## Anmerkungen aktivieren

Die Funktion ist standardmäßig deaktiviert. Aktualisieren Sie `@waline/client` und initialisieren Sie das Plugin, sobald beide Container im DOM sind. Geben Sie für `root` den Artikelinhalt und für `el` einen separaten Kommentarbereich an.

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

| Option    | Standardwert | Beschreibung                                                                                                                                                                                     |
| --------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `root`    | Erforderlich | CSS-Selektor oder `HTMLElement` für den Artikelinhalt.                                                                                                                                           |
| `exclude` | `[]`         | Zusätzliche CSS-Selektoren für auszuschließende Bereiche. Waline, Formulare und Skripte werden bereits übersprungen.                                                                             |
| `images`  | `false`      | Mit `true` lassen sich eindeutig identifizierbare Bilder außerhalb von Links kommentieren.                                                                                                       |
| `display` | `'badge'`    | Ein Zähler oben rechts an der Hervorhebung zeigt alle Kommentare einschließlich Antworten an. Mit `'popover'` blenden Sie die Zähler aus und öffnen Diskussionen per Klick auf die Hervorhebung. |
| `storage` | `'auto'`     | Zur Wahl stehen `'auto'`, `'native'` und `'markdown'`. Details folgen unten.                                                                                                                     |

::: warning Nur für öffentliche Inhalte aktivieren

Beim Absenden werden die Auswahl und der umgebende Text gespeichert. Die Auswahl darf bis zu 1.000 UTF-16-Codeeinheiten umfassen, der Kontext auf jeder Seite bis zu 32. Bei Bildern werden die vollständige URL und der Alternativtext (`alt`) gespeichert. Sobald der Kommentar öffentlich ist, können Leser diese Daten einsehen. Schließen Sie private Inhalte und Bilder mit temporären Zugangsdaten in der URL über `exclude` aus.

:::

## Speicherung und Aktualisierung

Aktualisieren Sie den Server für die native Speicherung. Waline speichert den Anker im Feld `anchor` des Hauptkommentars. Der Client lädt die Anker für den Artikelpfad seitenweise. So sind Hervorhebungen schon sichtbar, bevor die entsprechende Kommentarseite geladen ist. Beim Öffnen ruft `GET /api/comment?path=/article&ids=101,102,103` fehlende Hauptkommentare und deren sichtbare Antworten ab, mit bis zu 100 IDs pro Anfrage.

- **MySQL, TiDB, PostgreSQL und SQLite** enthalten die Spalte in den neuen Initialisierungsskripten. Fehlt sie in einer bestehenden Datenbank, passen Sie das Tabellenpräfix an und führen Sie einmal `ALTER TABLE wl_comment ADD COLUMN anchor TEXT;` aus.
- **Cloudflare D1** benötigt die ausstehenden Migrationen aus `@waline/worker/migrations` einschließlich `0003_comment_anchor.sql`. Wenden Sie diese mit Wrangler an.
- **MongoDB, CloudBase, LeanCloud und GitHub CSV** erfordern nur ein Serverupdate.

`'native'` setzt die Anker-API voraus. `'auto'` verwendet zunächst die native Speicherung und wechselt nur dann zu Markdown, wenn ein älterer Server erfolgreich eine normale Kommentarliste zurückgibt. Netzwerk- und Datenbankfehler lösen keinen Wechsel aus.

Lehnt ein älterer Server Ankeranfragen ab, setzen Sie `storage` auf `'markdown'`. Dieser Modus bettet den Anker als Link in ein Markdown-Zitat am Kommentaranfang ein und lädt alle sichtbaren Kommentare des Artikels seitenweise. Bei vielen Kommentaren entstehen zusätzliche Anfragen. Ein Serverupdate konvertiert alte Zitate nicht. Verwenden Sie weiterhin `'markdown'`, um alle alten Hervorhebungen zu finden.

## Diskussionen lesen und verwalten

Klicken Sie auf eine Hervorhebung oder den Zähler, um alle Diskussionen zur Textstelle zu sehen. Im Eingabefeld oben können Sie ohne erneutes Markieren eine Diskussion beginnen. Mit **Antworten** reagieren Sie auf einen bestimmten Kommentar. Das Panel und der Kommentarbereich sind gleichzeitig nutzbar und behalten getrennte Entwürfe.

Markieren Sie bei geöffnetem Panel eine andere Stelle. Mit **Auswahl kommentieren** wechseln Sie zu dieser Stelle und sehen die dortigen Diskussionen.

Bei überlappenden Textstellen wechseln Sie über die Registerkarten. Auf Mobilgeräten öffnet sich das Panel am unteren Bildschirmrand. Mit **Link zur Diskussion** kopieren Sie einen Link mit der Endung `#waline-annotation-<objectId>`.

Nach Änderungen sucht das Plugin die Stelle anhand des ursprünglichen Textes und seines Kontexts. Ohne eindeutigen Treffer bleibt das Zitat in der Kommentarliste. Bei nativer Speicherung können angemeldete Verfasser oder Administratoren die Diskussion öffnen, **Neu zuordnen** wählen, eine neue Stelle markieren und bestätigen.

## Single-Page-Anwendungen

Rufen Sie `waline?.update({ path: window.location.pathname })` auf, sobald der neue Artikel im DOM ist. Falls Sie für `root` ein DOM-Element übergeben haben, das ersetzt wurde, übergeben Sie im selben Aufruf eine neue `annotation`-Konfiguration für das neue Element. Rufen Sie beim Entfernen der Komponente `waline?.destroy()` auf, um Hervorhebungen und Ereignislistener zu entfernen.
