---
title: Annotazioni
icon: format
order: 9
---

I lettori possono selezionare testo o codice e fare clic su **Commenta la selezione**. Le annotazioni compaiono anche tra i commenti dell’articolo e usano le stesse impostazioni di accesso, risposta e moderazione.

<!-- more -->

## Attivare le annotazioni

Le annotazioni sono disattivate per impostazione predefinita. Aggiorna `@waline/client` e inizializza il plugin dopo il montaggio dei due contenitori. Imposta `root` sul corpo dell’articolo e `el` su un contenitore separato per i commenti.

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

| Opzione   | Valore predefinito | Descrizione                                                                                                                                                                                 |
| --------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `root`    | Obbligatorio       | Selettore CSS o `HTMLElement` per il corpo dell’articolo.                                                                                                                                   |
| `exclude` | `[]`               | Altri selettori CSS da ignorare. Il plugin esclude già Waline, i moduli e gli script.                                                                                                       |
| `images`  | `false`            | Con `true` si possono commentare le immagini identificabili in modo univoco al di fuori dei link.                                                                                           |
| `display` | `'badge'`          | Mostra il numero di commenti, risposte incluse, in alto a destra del passaggio evidenziato. Usa `'popover'` per nascondere il contatore e aprire la discussione facendo clic sul passaggio. |
| `storage` | `'auto'`           | Scegli `'auto'`, `'native'` o `'markdown'` come indicato di seguito.                                                                                                                        |

::: warning Attiva le annotazioni solo sui contenuti pubblici

La pubblicazione salva la selezione e il testo circostante. Il limite è di 1000 unità di codice UTF-16 per la selezione e 32 per lato. Per le immagini vengono salvati l’URL completo e il testo alternativo (`alt`). Quando il commento diventa pubblico, i lettori possono accedere a questi dati. Usa `exclude` per escludere contenuti privati e immagini con credenziali temporanee nell’URL.

:::

## Archiviazione e aggiornamenti

Aggiorna il server per usare l’archiviazione nativa. Waline salva l’ancoraggio nel campo `anchor` del commento principale. Il client carica gli ancoraggi per percorso dell’articolo, una pagina alla volta. Le evidenziazioni appaiono prima di raggiungere la pagina dei commenti corrispondente. All’apertura, `GET /api/comment?path=/article&ids=101,102,103` recupera i commenti principali mancanti e le risposte visibili, fino a 100 ID per richiesta.

- **MySQL, TiDB, PostgreSQL e SQLite** includono la colonna nei nuovi script di inizializzazione. Se manca in un database esistente, adatta il prefisso della tabella ed esegui `ALTER TABLE wl_Comment ADD COLUMN anchor TEXT;` una sola volta.
- **Cloudflare D1** richiede di applicare con Wrangler le migrazioni in sospeso in `@waline/worker/migrations`, inclusa `0003_comment_anchor.sql`.
- **MongoDB, CloudBase, LeanCloud e GitHub CSV** richiedono solo l’aggiornamento del server.

`'native'` richiede l’API degli ancoraggi. La modalità `'auto'` prova prima l’archiviazione nativa e passa a Markdown solo se un vecchio server restituisce correttamente un normale elenco di commenti. Gli errori di rete o del database non provocano il passaggio.

Se il vecchio server rifiuta le richieste di ancoraggi, imposta `storage` su `'markdown'`. Questa modalità incorpora l’ancoraggio nel link di una citazione Markdown all’inizio del commento e carica per pagine tutti i commenti visibili dell’articolo. Con molti commenti aumentano le richieste. L’aggiornamento del server lascia invariate le vecchie citazioni. Mantieni `'markdown'` per ritrovare tutte le evidenziazioni precedenti.

## Leggere e gestire le discussioni

Fai clic su un passaggio evidenziato o sul relativo contatore per vedere tutte le discussioni associate. Il campo in alto consente di avviarne una senza selezionare di nuovo il testo. Fai clic su **Rispondi** per partecipare a una discussione. Puoi scrivere contemporaneamente nel pannello e nella sezione principale dei commenti. Ciascuno conserva la propria bozza.

Con il pannello aperto, seleziona un altro passaggio e fai clic su **Commenta la selezione** per visualizzarne le discussioni.

Usa le schede per passare tra selezioni parzialmente sovrapposte. Sui dispositivi mobili il pannello si apre in basso. Copia il **Link alla discussione** per condividere un URL che termina con `#waline-annotation-<objectId>`.

Dopo una modifica, il plugin cerca il passaggio usando il testo originale e il contesto. Se la posizione è incerta, la citazione rimane nell’elenco dei commenti. Con l’archiviazione nativa, l’autore o un amministratore che ha effettuato l’accesso può aprire la discussione, scegliere **Ricollega**, selezionare la nuova posizione e confermare.

## Applicazioni a pagina singola

Dopo il montaggio del nuovo articolo, chiama `waline?.update({ path: window.location.pathname })`. Se l’elemento DOM passato a `root` è stato sostituito, passa nella stessa chiamata una configurazione `annotation` che punti al nuovo elemento. Allo smontaggio chiama `waline?.destroy()` per rimuovere le evidenziazioni e i gestori di eventi.
