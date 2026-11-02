# Importare le citazioni Notion in Social

L’importatore di Social legge soltanto le voci attive del data source `Citazioni` e non modifica Notion. Mappa `Titolo`, `Autore`, `Citazione` e `Fonte`; usa `Data` per ordinare e `Preferito` per il filtro.

## Configurazione

Il collegamento Notion disponibile in Codex serve a questa chat: Day Atlas deve avere una propria connessione server-side.

1. Crea una connessione interna Notion con permesso di lettura dei contenuti.
2. Condividi il database `💬 Citazioni` con la connessione tramite **Aggiungi connessioni**.
3. Imposta queste variabili nell’ambiente server locale e in quello di produzione:

   ```dotenv
   NOTION_API_TOKEN=il-token-della-connessione
   NOTION_CITATIONS_DATA_SOURCE_ID=40be4fc8-09f4-81ff-94e5-000b58231557
   ```

Non inserire il token nel codice, nel repository o in una variabile `NEXT_PUBLIC_*`. Riavvia il server locale dopo aver aggiornato `.env.local`.

La route è protetta dallo stesso controllo editor della pagina `/social`; se le variabili mancano, l’importatore mostra che il collegamento server non è configurato.
