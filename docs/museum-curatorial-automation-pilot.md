# Elaboratore curatoriale locale — pilota senza Gemini

Verifica del 9 ottobre 2026, branch `feature/museum-guided-observation`, base `7cc78e36de5af54e325cb360aaa00b39116a7b97`.

## Risultato misurato

Tre proposte documentali su cinque opere; zero localizzazioni verificate e zero record importabili. Nessuna chiamata Gemini, scrittura Supabase, modifica dell’Editor o pubblicazione. Chase, Millet e Arcimboldo restano invariati.

| ID del catalogo | Fonte recuperata | Proposta | Coordinate / importazione |
| --- | --- | --- | --- |
| `poussin-automne` | Louvre, HTTP 200, INV 7305 | Il grappolo di Canaan: soggetto e legame con l’autunno documentati nella scheda | Assenti / no |
| `church-autumn` | Thyssen, HTTP 200, 1980.86 | L’albero e la riva: inquadratura e riflessi descritti dal museo | Assenti / no |
| `cole-catskill-early-autumn` | Met API, HTTP 200, 10501 / 95.13.3 | Incompleta: metadati, senza descrizione di un particolare | Assenti / no |
| `monet-autumn-argenteuil` | Courtauld, HTTP 200, P.1932.SC.274 | Arancio e blu sulla Senna: colori, pennellate e incisioni documentati | Assenti / no |
| `goya-vendimia-otono` | Prado, HTTP 403 | Incompleta: fonte non accessibile | Assenti / no |

Le fonti esatte, gli orari di recupero, gli hash delle risposte utilizzate, inventari, metadati, brevi evidenze e motivi di incompletezza sono in [proposte documentali](examples/museum-curatorial-proposals.v1.json). Non è un file di importazione: usa `pilotReportVersion`, non `schemaVersion`, e non alimenta un archivio parallelo.

Il Met restituisce metadati attraverso la [API ufficiale](https://collectionapi.metmuseum.org/public/collection/v1/objects/10501). La richiesta a `robots.txt` del sito restituisce 429: il client interrompe il recupero della pagina descrittiva. Anche una prima ricognizione diretta della scheda aveva ricevuto 429. Non sono stati utilizzati testi indicizzati per aggirare il blocco. Il Prado restituisce 403; nessun tentativo alternativo.

La scheda [Courtauld](https://gallerycollections.courtauld.ac.uk/object-p-1932-sc-274) contiene un campo `Label Text` nel markup catalografico: l’adattatore lo estrae esplicitamente. Questo recupero supera la precedente valutazione “soli metadati” di `museum-curatorial-source-pilot.md`; non dimostra che il sito sia cambiato.

## Esecuzione

Prerequisiti: dipendenze del repository installate e Node con supporto TypeScript nativo (verifica eseguita con Node 26.10.0).

```sh
cd /Users/antonello/.codex/worktrees/museum-guided-observation/taccuino-del-giorno
node scripts/museum-curatorial-pilot.mts --output-dir=/private/tmp/dayatlas-curatorial-pilot
# Selezione successiva, sempre dal catalogo esistente:
node scripts/museum-curatorial-pilot.mts --ids=poussin-automne,church-autumn --output-dir=/private/tmp/dayatlas-curatorial-pilot
```

Il comando legge il catalogo incluso in `seasonal-artwork.ts`, senza configurazioni persistite o credenziali. Consente 1–20 ID distinti. Scrive `proposals.json` e `source-cache/` esclusivamente fuori dal repository. Un’opera priva di fonte supportata o regola riconosciuta resta incompleta. Il limite di 20 richieste può interrompere campioni più grandi: il problema viene riportato senza ampliare automaticamente il budget.

### Recupero ripetibile

- Solo HTTPS e sei host museali esplicitamente consentiti; nessun redirect seguito, nessuna immagine remota scaricata.
- GET sequenziali; intervallo minimo di un secondo, timeout di 15 secondi, massimo 20 richieste per esecuzione (inclusi robots e API), risposta massima di 2 MB.
- Politica robots rispettata prima della scheda: specificità dell’agente, precedenza del percorso più lungo, wildcard e Allow. Un robots mancante (404) consente il recupero; una politica inaccessibile impedisce di procedere.
- `Crawl-delay` rispettato conservativamente; oltre 30 secondi il client rinuncia. `Retry-After` può estendere il blocco oltre la cache ordinaria.
- Cache di 24 ore, anche per errori e dinieghi; nessun retry automatico, identità della scheda controllata prima di usarne il testo.
- Cache HTML/JSON integrale temporanea fuori da Git; nel risultato solo metadati limitati, riferimenti, hash e un estratto massimo di 20 parole per fonte.

La prima esecuzione del client ha effettuato 11 richieste contando le politiche robots. Le successive esecuzioni hanno effettuato zero richieste e conservato le stesse tre candidature. Il report versionato rappresenta l’ultima ripetizione da cache; timestamp di generazione e indicatore cache possono variare.

### Limite della sintesi

Questo pilota dimostra recupero, estrazione e selezione automatica di evidenze, non una comprensione curatoriale generale. Le sintesi italiane sono modelli testuali originali scritti per il campione, abilitati soltanto se identità, ID dell’opera e tutte le clausole documentali coincidono nello stesso paragrafo. Le regole sono quattro; quella predisposta per Cole non produce alcuna proposta nella prova reale.

Per nuove opere il recupero è riutilizzabile, ma le regole attuali non generano nuove note autonomamente. Estendere manualmente una regola per ogni opera non è la soluzione finale desiderata. Il passo successivo richiede una sintesi vincolata alle evidenze, generalizzabile e verificata, insieme alla localizzazione semantica. Le descrizioni non riconosciute non vengono trasformate in significati o intenzioni ipotetiche.

## Identificazione visiva: non disponibile

Ispezione reale del Mac: Apple M1, 8 core CPU, 16 GB di memoria. La rilevazione `memory_pressure` indicava 48% di memoria libera di sistema; swap utilizzato circa 1,1 GB. Sono fotografie del momento, non memoria garantita per un modello.

Ollama 0.34.4 è installato, ma il servizio non è avviato e non risultano modelli nel suo archivio. Il pacchetto Python `mlx` è presente; `mlx_vlm`, `torch`, `transformers` e `cv2` non risultano disponibili nel runtime controllato. Le directory locali note di Ollama, Hugging Face e LM Studio non hanno restituito pesi visivi. Nessun modello è stato installato, avviato o scaricato.

Non è stato quindi possibile eseguire la prova semantica sull’immagine. Nessuna coordinata è stata dedotta dal testo, dalla salienza o da una lettura manuale di Codex. Il comando riporta `localization.state: unavailable`; non dichiara una prova di visione automatica.

Sono state lette solo le cinque immagini WebP già presenti: dimensioni e SHA-256 sono registrati nel report per legare una futura misura all’immagine esatta. Questo controllo identifica i file; non identifica i particolari.

### Esportazione e validatore esistente

`createVerifiedCuratorialBundle` è soltanto una barriera di serializzazione per un futuro localizzatore: distingue prove proposte/non disponibili da una prova verificata dichiarata, richiede identità del candidato, hash della fonte e dell’immagine, dimensioni, box finito e interno all’immagine, identificativi degli strumenti e hash dell’artefatto di verifica. Converte centro e semiraggi in coordinate normalizzate, assegna un UUID stabile e usa il validatore esistente `schemaVersion: 1`. Accetta soltanto record senza errori o warning, in stato `draft`, non primari.

Il serializer non esegue né autentica la verifica semantica: l’eventuale motore dovrà produrre realmente e conservare l’artefatto indicato. Una dichiarazione `verified` inventata non è una prova. Il CLI non accetta prove o coordinate esterne e non chiama questo percorso nella configurazione attuale.

Nessun JSON importabile viene emesso: un bundle vuoto è invalido per l’archivio. I box sintetici nei test verificano esclusivamente conversione e validazione, non accuratezza visiva.

## Condizioni di riutilizzo

Fonti accessibili non implicano diritti automatici sulle immagini. Il pilota non produce ritagli, esportazioni visive o pubblicazioni.

- [Louvre, condizioni](https://collections.louvre.fr/en/page/cgu): conservare attribuzione e verificare l’uso previsto prima della pubblicazione.
- [Scheda Thyssen](https://www.museothyssen.org/en/collection/artists/church-frederic-edwin/autumn): le condizioni sulle immagini richiedono autorizzazione scritta preventiva per dettagli/riproduzioni parziali. Da risolvere prima di automatizzare ritagli o export.
- [Met Open Access](https://www.metmuseum.org/policies/terms-and-conditions), [documentazione API](https://metmuseum.github.io/): il record indica dominio pubblico; rispettare condizioni e limiti del servizio.
- Courtauld: la scheda indica CC BY-NC 4.0 per l’immagine e obbligo di credito; verificare compatibilità dell’uso futuro.
- Prado: fonte negata, nessun contenuto recuperato o riutilizzato.

## Valutazione delle tre soluzioni

| Soluzione | Qualità curatoriale / coordinate | Copertura | Intervento umano, costi, manutenzione |
| --- | --- | --- | --- |
| A — Solo fonti | Evidenze ufficiali utili; nessuna localizzazione semantica dimostrata | Misurati 3/5 candidati documentali, 0/5 importabili; campione selezionato, non stima del catalogo | Revisione delle note e delle coordinate necessaria. Nessuna inferenza a pagamento; richieste limitate e manutenzione degli adattatori/regole |
| B — Fonti + visione locale | Grounding promettente, accuratezza su dipinti e verifica delle note ancora da misurare | Nessuna percentuale stimabile dalla prova attuale | Risorse locali e tempi di inferenza; nessuna quota Gemini. Installazione, pesi, aggiornamenti, benchmark e revisione dei casi ambigui necessari |
| C — Visione esterna indipendente | Possibile alternativa per grounding e sintesi; nessuna valutazione effettuata | Non misurata | Nessuna integrazione effettuata. Prezzi, latenza, gestione dati/diritti e qualità da confrontare prima di scegliere un servizio |

Raccomandazione: un benchmark separato e autorizzato con [Qwen2.5-VL 3B quantizzato a 4 bit](https://huggingface.co/mlx-community/Qwen2.5-VL-3B-Instruct-4bit) attraverso [MLX-VLM](https://github.com/Blaizzy/mlx-vlm). Qwen documenta il [grounding di regioni](https://qwenlm.github.io/blog/qwen2.5-vl/); MLX-VLM offre un runtime per Apple Silicon. Alternativa da confrontare: [Qwen3-VL 4B su Ollama](https://ollama.com/library/qwen3-vl:4b). Non sono stati scaricati pesi per nessuna delle due opzioni.

Su un M1 da 16 GB un modello piccolo quantizzato è una candidatura ragionevole, da eseguire sequenzialmente. Non sono state misurate RAM di picco, latenza o precisione: non si promette una velocità. Servono una prova sul file reale, verifica indipendente della corrispondenza semantica del box, ripetizione delle misure, gestione dell’ambiguità, artefatti conservati e revisione umana iniziale. La stabilità delle coordinate da sola non dimostra che il dettaglio sia corretto.

Il futuro “Elabora mancanti” dovrà includere anche estrazione/sintesi generalizzabile con citazioni verificabili. Prima di attivarlo nell’Editor occorre misurare separatamente copertura documentale, qualità delle note e accuratezza semantica dei box; fallimenti e dubbi devono restare incompleti.

## Controlli

- Typecheck: `npx tsc --noEmit --incremental false`.
- 43 test pertinenti: processor, archive, guided-observation e seasonal-artwork. Coprono cache, dinieghi, robots, timeout, limiti, ripetizioni, identità, incompletezza, serializzazione, separazione del report reale e conservazione dei tre prototipi approvati.
- ESLint mirato ai tre nuovi file di codice.
- Build completata con variabili Supabase indirizzate esclusivamente a localhost e chiavi fittizie; fallback locali per database assente. Warning del runtime Node e doppia libreria libvips presenti, nessun errore di build.
- `git diff --check`.
- Nessuna verifica visiva automatizzata del Museo e nessuna nuova prova PostgreSQL necessaria: il sistema persistente preesistente non è stato modificato.
