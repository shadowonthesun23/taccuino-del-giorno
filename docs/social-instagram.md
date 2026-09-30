# Social · Instagram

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

La terza sezione, sotto la caption, contiene **una sola Story Instagram**. `InstagramStory` riceve lo stesso `day` del carosello e della caption, nello stesso contenitore React con `key={date}`: il cambio data smonta insieme le tre sezioni, azzera il crop e invalida qualsiasi file/preparazione della giornata precedente. Non ci sono un secondo calendario, varianti o nuovi loader dell’opera.

La composizione nasce in verticale: quadro a piena superficie, data e stagione/giorno dell’anno in alto, titolo dell’opera, artista/anno, “Il giorno da custodire” e dominio in basso. Tutti i dati pittorici provengono dallo **stesso oggetto SeasonalArtwork** ricevuto da `/social`; non sono utilizzati `data.opera_giorno`, citazione, autore del giorno o altri contenuti della Tavola. Una vignetta trasparente protegge i testi e lascia libera la parte centrale del quadro. Non viene inserita la cartolina orizzontale in un contenitore verticale, né viene integrato il retro.

La preview è DOM/React a **1080 × 1920**, scalato via CSS in un viewport 9:16 responsive (fino a 440 px su desktop). `instagramStory.module.css` definisce tutte le misure della composizione nel canvas canonico. Il quadro è un vero `<img>` assolutamente posizionato, con left/top/width/height calcolati dalla geometria condivisa. I controlli sono esterni al nodo esportato. Posizione orizzontale/verticale (0–100%), zoom (1–3×), ripristino e drag Pointer Events sono indipendenti dall’inquadratura del carosello. Gli slider mantengono un’area touch di almeno 44 px.

**Fix export iPhone:** nel percorso originale il quadro era già un `<img>` caricato, decodificato e incorporato nel clone; l’export passava però anche quel livello attraverso il `foreignObject` SVG di `html-to-image`. La prova manuale su Chrome iOS ha mostrato testi/overlay presenti e quadro assente, mentre la preview era corretta. Per eliminare la dipendenza da quel passaggio, l’export disegna direttamente nel canvas nativo l’immagine incorporata, copiando gli stessi left/top/width/height frazionari della preview, senza ricalcolare il crop. Il clone DOM viene poi reso trasparente soltanto sul fondo e sul quadro già disegnato: gradienti e testi originali vengono rasterizzati sopra al quadro, senza modificare font, dimensioni, margini o overlay. Questo percorso è identico su desktop e mobile; la preview rimane intatta. Il dettaglio interno del difetto WebKit non è stato misurato sul dispositivo: il fix aggira il livello di rasterizzazione che perdeva l’immagine.

La chiave React della Story include data, ID/URL del quadro e metadata visibili: un cambio opera anche nella stessa data smonta la Story, invalidando file preparati e lavori pendenti. Cambi di X/Y/zoom e drag continuano a chiamare l’invalidazione esistente.

**Salva** e **Condividi** rasterizzano soltanto al tocco. La preparazione conserva un unico file per la composizione corrente e condivide il lavoro asincrono fra richieste concorrenti; un blocco sincrono evita doppi click/delivery. Ogni modifica del crop invalida il file. Se il quadro manca o non si carica, l’export resta disabilitato con messaggio e retry. Errori di incorporamento, rasterizzazione e codifica non producono un file vuoto; il clone viene sempre rimosso.

Formato scelto: **JPEG, qualità 0.96**, `instagram-story-YYYY-MM-DD.jpg`, 1080×1920. Il quadro e la vignetta coprono tutta la superficie, quindi non serve trasparenza: JPEG mantiene la qualità pittorica con un peso più contenuto rispetto al PNG e corrisponde ai file del carosello. L’anteprima non viene rasterizzata all’apertura della pagina; `html-to-image` è importato solo durante l’export.

Da `app/components/socialStoryExport.ts` vengono esposti soltanto helper tecnici già esistenti: attesa/decode immagini, incorporamento come data URL e fallback canvas da immagine caricata, riconoscimento mobile, attesa dei paint, verifica condivisione file e download object URL. `canShareFiles` mantiene **di default** il comportamento mobile-only del vecchio prodotto; il nuovo flusso abilita anche il menu nativo desktop quando supportato. Gli URL pittorici esterni usano il proxy immagini esistente. L’export mantiene `cacheBust: false`, `includeQueryParams: true`, pixel ratio 1 e la presenza minima del frame nel viewport richiesta da iOS. Su mobile si conserva il warm-up tecnico prima del passaggio finale: soltanto quest’ultimo viene codificato e consegnato come file, non è una seconda esportazione utente.

Condividi usa `navigator.canShare({ files })` e `navigator.share`. Se non sono disponibili, scarica il file. `AbortError` viene trattato come annullamento, senza scaricare. Se iOS perde il gesto iniziale durante la rasterizzazione (`NotAllowedError`), il file rimane pronto e il messaggio invita a toccare nuovamente **Condividi**; quel tocco chiama immediatamente il menu nativo, senza un’altra rasterizzazione. Salva riutilizza lo stesso file preparato.

`SocialStories.tsx`, `/social-preview/` e il renderer/download delle Stories della Tavola restano invariati: nessun loro layout o contenuto viene riutilizzato. Il nuovo exporter accetta un DOM 9:16 autonomo, così una futura composizione potrà usarlo senza introdurre ora una seconda Story. Carosello, caption, Gemini, login, auth, proxy, Editor e home non vengono modificati. Non è implementato X e non è presente un selettore di piattaforma.

Test Story: `tests/instagram-story.test.mts` e `tests/instagram-story-export.test.mts`. Verificano dimensioni, data condivisa e identità dell’opera, conteggio degli anni bisestili, filename, cover/limiti/drag con scale diverse, preparazione unica e invalidazione anche per data/opera, retry dopo errore, cleanup del clone, incorporamento mobile, disegno nativo del quadro anche quando il raster DOM non contiene immagini, conservazione delle coordinate frazionarie e della preview, warm-up con una sola codifica JPEG, canShare/share, AbortError, NotAllowedError e fallback download. Usano DOM e API simulate, senza browser automation.

Test focalizzati: `tests/login-server.test.mts`, `tests/instagram.test.mts` e `tests/instagram-server-export.test.mts`. I test server utilizzano credenziali e risposte simulate: nessuna chiamata reale a Gemini o Supabase. Verificano login server-side, sessione, cookie propagati, 303, sicurezza di next, HTTP LAN/HTTPS, dati salvati/override/manuale, protezioni e redirect delle tre route, errori AI distinti, fallback limitato, deadline con timer simulati, separazione del pensiero, bozze, hashtag, geometria del quadro, crop dello stesso raster e condivisione dei due file.

La verifica tecnica comprende test mirati, TypeScript, ESLint sui file interessati, build e `git diff --check`. Nessun controllo browser o screenshot automatico è stato eseguito: composizione visiva e salvataggio/condivisione sul dispositivo restano da controllare localmente.
