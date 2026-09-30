# Social · Instagram — prima tranche

Route privata autonoma: `/social`, con accesso dall’header dell’Editor. Non richiede il passaggio dall’Editor o dallo Studio. La data iniziale è quella di Roma; sono disponibili precedente, oggi, successivo e calendario. Il parametro `data` può essere conservato nell’URL.

## Accesso e dati

Il matcher di `proxy.ts` e il classificatore condiviso comprendono `/editor`, `/studio` e `/social`, incluse le rispettive sottoroute. Il redirect conserva pathname e query nel parametro `next`, oltre ai cookie di sessione aggiornati. `/social` controlla nuovamente l’autorizzazione server e ha metadata `noindex, nofollow`. Entrambi gli endpoint Social verificano le credenziali tramite `getEditorAuthorization`, compreso il controllo dell’origine già usato dall’Editor.

`lib/social/load-instagram-day.ts` legge `contenuti_giornalieri`, applica gli stessi helper di override editoriale della home e dell’Editor (saltandoli per le giornate manuali), riutilizza metadata autore e configurazione stagionale. Non crea tabelle, non scrive in Supabase, non genera una giornata mancante e non usa il contenuto di fallback della home. Se manca una giornata salvata, l’interfaccia lo segnala. Se manca il quadro stagionale configurato, la caption resta utilizzabile e l’export del carosello è disabilitato.

L’opera del giorno è il **quadro stagionale della cartolina**. Il loader risolve una sola volta `seasonalArtwork` per data/stagione/configurazione e lo fornisce sia al carosello sia alla caption e al contesto del pensiero. Titolo, artista e anno provengono da `SeasonalArtwork.title`, `.artist` e `.year`; il valore dell’anno viene mantenuto come salvato. `data.opera_giorno` non è una sorgente Social.

Il form login esegue un POST nativo a `/auth/login`. Il Route Handler autentica con Supabase SSR; l’helper dedicato `lib/supabase/login.ts` propaga i cookie ufficiali (anche suddivisi in chunk) direttamente nella risposta, senza sopprimere errori di scrittura. La stessa risposta restituisce HTTP **303** con `Location` relativa al `next` interno validato. Non c’è autenticazione client-side né navigazione JavaScript dopo il sign-in. Il POST verifica same-origin e account autorizzato; percorsi esterni, protocol-relative, backslash e caratteri di controllo non sono accettati. In sviluppo i cookie rimangono `secure: false`, compatibili con HTTP su IP LAN, con `SameSite=Lax` e senza Domain manuale. In produzione sono Secure.

I log `[auth/login]` indicano successo, presenza della sessione, nomi dei cookie prodotti e match con l’account editor. I log `[auth/proxy]` indicano i nomi dei cookie Supabase **arrivati nella GET prima del refresh**, esito claims, presenza di `sub` e match editor. Non contengono credenziali, token, ID utente o valori dei cookie. Consentono di distinguere cookie non persistiti, validazione della sessione fallita e account non autorizzato. La verifica reale su Chrome iOS resta manuale.

Il controllo same-origin usa Host e protocollo effettivi (con gli header forwarded), anziché l’hostname di ascolto eventualmente presente in `request.url`. Origini diverse e header ambiguamente contraddittori sono respinti in qualsiasi ambiente; l’utente autorizzato è sempre obbligatorio.

## Carosello

`InstagramCarousel` mostra una sola tela canvas nativa di **2160 × 1350**. Il renderer dedicato usa la stessa famiglia editoriale IM Fell Double Pica e la firma JaneAust della cartolina, lo stesso quadro stagionale e la sua inquadratura iniziale. Il quadro viene caricato una sola volta per la data; gli URL esterni passano dal proxy immagini esistente, gli asset locali vengono letti direttamente. Il blob viene incorporato e decodificato prima del disegno. I font sono caricati esplicitamente tramite `document.fonts`.

Il canvas nativo evita la serializzazione `foreignObject` di html-to-image e i passaggi aggiuntivi che richiede sui browser iOS. La cartolina pubblica e gli exporter esistenti restano intatti. Vengono riprese le loro soluzioni per immagini incorporate, caricamento font, JPEG di qualità 0.96, nomi dei file e download tramite object URL.

Posizione orizzontale, verticale e zoom modificano un unico rettangolo di copertura dell’opera. Il trascinamento usa Pointer Events, anche touch. Il disegno è continuo; data e informazioni dell’opera sono nella metà sinistra, stagione e firma nella destra. Il blocco inferiore destro contiene soltanto “Il giorno da custodire” e `dayatlas.vercel.app`, entrambi allineati a destra con margine di 104 px. La linea di taglio è un elemento HTML separato, mai disegnato nel canvas.

L’export **non ridisegna il master**: legge il raster visibile e crea due crop contigui, interamente copiati prima di iniziare la codifica asincrona:

- slide 1: `drawImage(master, 0, 0, 1080, 1350, 0, 0, 1080, 1350)`;
- slide 2: `drawImage(master, 1080, 0, 1080, 1350, 0, 0, 1080, 1350)`.

Nomi: `instagram-YYYY-MM-DD-01.jpg` e `instagram-YYYY-MM-DD-02.jpg`. Non ci sono ricomposizione, margini o sovrapposizioni al taglio. Una successiva modifica di inquadratura invalida i file preparati.

## Smartphone: export, Salva e Condividi

Prima si usa **Esporta carosello**. Una volta preparati i file, vengono offerte **Salva** e, se `navigator.canShare({ files })` conferma il supporto, **Condividi**. Questa sequenza conserva un nuovo gesto utente per aprire il menu iOS; non tenta la condivisione dopo un lungo rendering asincrono.

Condividi passa entrambe le slide nello stesso array `files`. La chiusura del menu con `AbortError` è silenziosa. Se il browser rifiuta la condivisione, l’interfaccia indica di usare Salva. Non viene promessa la creazione diretta di un post Instagram.

Salva richiede il download dei due JPEG; sono sempre disponibili anche **Salva slide 1** e **Salva slide 2**, per i browser che limitano i download multipli. Il passaggio effettivo in Foto dipende dal menu del dispositivo. Il supporto su iPhone fisico deve essere verificato dall’utente.

## Caption e pensiero

`lib/social/instagram.ts` assembla deterministicamente citazione e attribuzione, ricorrenza dell’autore, quadro stagionale, sito e hashtag. Riutilizza il verificatore di ricorrenza esistente e il genere verificato; quando il genere non è disponibile, conserva la formulazione della descrizione salvata oppure usa una frase neutra. Non deduce il genere dal nome. Informazioni mancanti vengono omesse.

Gli hashtag sono 4–6 quando i dati lo permettono: base DayAtlas/IlGiornoDaCustodire, autore, artista dell’opera e CitazioneDelGiorno. Normalizzazione Unicode, rimozione di punteggiatura/spazi e deduplica senza distinzione di maiuscole; non vengono aggiunti tag casuali per raggiungere un numero minimo.

Al primo caricamento, senza una bozza manuale o un pensiero conservato, viene richiesto un pensiero editoriale. L’endpoint `POST /api/social/instagram/thought` accetta soltanto data e stile per costruire il contesto: ignora eventuali fatti aggiunti dal browser e rilegge la giornata server-side. Usa SDK `@google/generative-ai`, chiave server `GEMINI_API_KEY` e configurazione `GEMINI_MODEL` esistenti, con il medesimo default `gemini-2.5-flash`. Per indisponibilità, quota o timeout ammette un solo tentativo alternativo su `gemini-3.5-flash-lite`, già presente nell’infrastruttura di generazione del progetto. Le due chiamate condividono un budget di 35 secondi, con abort e deadline espliciti; non ci sono retry illimitati. Non è richiesta una nuova env. Restituisce soltanto `{ thought }`, con schema JSON del provider e parsing locale; accetta anche un blocco JSON delimitato da fence.

Gli errori AI restituiscono JSON `{ code, message }`: `ai_not_configured`, `provider_unavailable`, `provider_error`, `provider_quota`, `empty_response`, `invalid_response`, `timeout`; `day_unavailable` distingue un errore di caricamento server-side. I log contengono codice, status del provider, modello e tentativo, mai errore SDK grezzo o contenuto generato. La caption fattuale e la bozza manuale restano disponibili anche quando tutti i tentativi falliscono; non viene inserito un pensiero fittizio. Un fallback di modello non garantisce disponibilità o quota: entrambe dipendono dal progetto Google associato alla chiave.

Il prompt vieta dati biografici, date, nomi, nuove citazioni, link, emoji e formule stereotipate. La validazione limita il risultato a 20–45 parole per Editoriale/Riflessivo o 12–35 parole in una frase per Essenziale, e respinge numeri, citazioni tra virgolette, nomi del contesto, hashtag e cliché principali. Un risultato respinto resta un errore recuperabile: non viene inventato un testo di ripiego.

**Rigenera pensiero** e il cambio stile generano soltanto il pensiero. La composizione fattuale e gli hashtag rimangono invariati. Dopo una modifica manuale della textarea, un nuovo pensiero non sostituisce la caption: resta disponibile separatamente. **Ripristina automatico** applica esplicitamente l’ultima composizione automatica. La bozza è conservata in localStorage per data e Instagram, con versione del formato. Copia usa Clipboard API; se non disponibile, seleziona il testo per la copia manuale.

## Stories e verifica

La pagina è composta da sezioni indipendenti. La sezione Stories è una predisposizione discreta; `/social-preview`, `SocialStories.tsx` e `socialStoryExport.ts` non sono stati modificati. Non è implementato X e non è presente un selettore di piattaforma.

Test focalizzati: `tests/login-server.test.mts`, `tests/instagram.test.mts` e `tests/instagram-server-export.test.mts`. I test server utilizzano credenziali e risposte simulate: nessuna chiamata reale a Gemini o Supabase. Verificano login server-side, sessione, cookie propagati, 303, sicurezza di next, HTTP LAN/HTTPS, dati salvati/override/manuale, protezioni e redirect delle tre route, errori AI distinti, fallback limitato, deadline con timer simulati, separazione del pensiero, bozze, hashtag, geometria del quadro, crop dello stesso raster e condivisione dei due file.

La verifica tecnica comprende test mirati, TypeScript, ESLint sui file interessati, build e `git diff --check`. Nessun controllo browser o screenshot automatico è stato eseguito: composizione visiva e salvataggio/condivisione sul dispositivo restano da controllare localmente.
