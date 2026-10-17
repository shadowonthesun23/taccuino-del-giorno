# Stella da scoprire — prototipo desktop locale

## Perimetro

Quarta facciata della card Cielo, sul branch `feature/cielo-card-slides-planets`. Luna, carosello Pianeti e Appuntamenti mantengono il markup precedente; la navigazione comune passa a quattro pagine e l'ultima freccia successiva torna direttamente alla Luna. Nessun autoplay, nuovo modal o collegamento al Biglietto.

| Prima | Dopo |
|---|---|
| Tre facciate con tre indicatori | Quarta facciata Stella, quattro indicatori, stesse frecce e transizioni |
| Sei PNG in Downloads | Sei WebP trasparenti nel progetto, sorgenti lasciate intatte |
| Helper geografici e temporali privati | Esportazione minima delle funzioni già esistenti e un unico costruttore Observer condiviso |

## Asset e qualità

Percorso: `public/images/sky/stars/`. Conversione sharp 512×512 contain, WebP qualità 92, alphaQuality 100. Nessun filtro cromatico, fondo o ritaglio. Alpha confrontato con il PNG ridimensionato: differenza massima 0 per tutti gli asset. Controllate incisioni, raggi e ornamenti sui fondi light/dark, senza aloni evidenti.

| File | Originale PNG, byte | WebP, byte |
|---|---:|---:|
| star-sirius.webp | 1.185.551 | 80.576 |
| star-vega.webp | 1.938.988 | 124.760 |
| star-arcturus.webp | 1.651.657 | 118.910 |
| star-aldebaran.webp | 1.670.147 | 116.096 |
| star-antares.webp | 1.989.401 | 125.986 |
| star-capella.webp | 1.414.618 | 104.860 |
| Totale | 9.850.362 | 671.188 |

Risparmio: **93,19%**. Le illustrazioni sono simboliche, non fotografie o modelli della superficie stellare; questo è esplicitato nel tooltip. I PNG originali rimangono in `~/Downloads/day-atlas-stelle-assets/`.

## Catalogo e fonti

`lib/discovery-stars.ts` contiene soltanto le sei stelle richieste. Campi: id, nome astronomico e localizzato, costellazione, HR, RA in ore, declinazione in gradi, epoca, magnitudine V, moto proprio proiettato in RA e in declinazione, fonti, asset e nota curatoriale in sei lingue.

- Nomenclatura: [IAU Catalog of Star Names](https://iauarchive.eso.org/public/themes/naming_stars/), verificati tutti e sei i nomi nella tabella ufficiale. La pagina è stata letta direttamente perché il lettore web restituiva errori intermittenti.
- Astrometria: [Yale Bright Star Catalogue, V/50, quinta edizione rivista](https://cdsarc.cds.unistra.fr/viz-bin/ReadMe/V/50), [file originale](https://cdsarc.cds.unistra.fr/ftp/V/50/catalog.gz). Sono state estratte direttamente le righe HR 2491, 7001, 5340, 1457, 6134 e 1708. Coordinate FK5 con equinozio ed epoca J2000, moti propri in arcsec/anno; pmRA è **cos(dec) × dRA/dt**, come specifica il ReadMe. Magnitudini da catalogo, non misure in tempo reale; alcune stelle sono variabili o multiple.
- Note culturali verificate il 18 ottobre 2026, riscritte originalmente in sei lingue:
  - Sirio: «Ardente» in greco; in Egitto annunciava le piene del Nilo. [UAI, Canis Major](https://divulgazione.uai.it/index.php/Nomi_delle_stelle#Canis_Major_.28Cane_Maggiore.29) per il nome; [ESO Supernova, Flood warning](https://supernova.eso.org/exhibition/images/0107_B_nile-flooding-CCfinal/?lang=en) per il sorgere mattutino nell'antico Egitto, non una previsione idrologica moderna.
  - Vega: Nel nome arabo sopravvive un’aquila che scende in picchiata. [IAU OAE](https://iauarchive.eso.org/public/images/detail/ann22042r/), tradizione araba pre-islamica e Al-Nasr Al-Waqi.
  - Arturo: Gli antichi Greci la chiamarono «guardiano dell’Orsa». [UAI, Bootes](https://divulgazione.uai.it/index.php/Nomi_delle_stelle#Bootes_.28Bovaro.29), dal greco, Orsa Maggiore.
  - Aldebaran: Dall’arabo, «colei che segue»: in cielo insegue le Pleiadi. [UAI, Taurus](https://divulgazione.uai.it/index.php/Nomi_delle_stelle#Taurus_.28Toro.29), inseguimento apparente, non un legame fisico.
  - Antares: Il rosso la rese «rivale di Ares», il Marte dei Greci. [Smithsonian American Art Museum, Antares, exhibition label](https://www.si.edu/object/antares:saam_1980.36.13), nome greco e somiglianza cromatica con Marte.
  - Capella: È la «capretta» latina: tre stelle vicine sono i Capretti. [UAI, Auriga](https://divulgazione.uai.it/index.php/Nomi_delle_stelle#Auriga_.28Auriga.29) per il diminutivo latino; [NASA/JPL, febbraio 2023](https://science.nasa.gov/resource/whats-up-february-2023-skywatching-tips-from-nasa/) per le tre stelle dei Kids. Nessuna leggenda aggiunta.

Non si scaricano dati durante il rendering e non sono state introdotte API o dipendenze nuove.

## Calcolo e selezione

`lib/star-observation.ts` è un adattatore puro di astronomy-engine, non un secondo motore astronomico. Applica il moto proprio lineare nel sistema J2000, converte la direzione con `VectorFromSphere`, `Rotation_EQJ_EQD` e `EquatorFromVector`, quindi usa `Horizon` con rifrazione standard per altezza e azimut. Nessun `DefineStar`, registro globale o distanza inventata. I vettori unitari rappresentano soltanto direzioni.

Le coordinate delle tre città e la preferenza `useSkyRegion` sono quelle già utilizzate dai pianeti. Sono stati esposti `makeRomeDate`, `getDirection` e `formatTime`; il nuovo `getSkyObserver` centralizza le stesse coordinate senza cambiare i risultati dei pianeti.

La notte è delimitata dal mezzogiorno locale della data selezionata al mezzogiorno locale successivo. Non si sommano 24 ore: l'intervallo può durare 23 o 25 ore nel cambio CET/CEST. Poiché si impone Sole sotto −12°, i campioni utili appartengono alla sera della data scelta e al mattino seguente.

Campionamento ogni **10 minuti**. Una stella è idonea soltanto con Sole sotto −12°, altezza sopra 20° e una sequenza continua campionata lunga almeno 30 minuti. La fascia consigliata dura 30–60 minuti intorno alla migliore altezza, interamente dentro una sequenza valida. Direzione cardinale riferita al campione migliore; altezza massima e durata restano disponibili nel risultato ma non affollano la card.

La qualità pesa altezza (60%), durata utile (25%) e luminosità (15%). La rotazione di base resta ancorata al giorno ISO: ogni stella idonea conserva una posizione e quelle entro 0,18 dalla qualità migliore ne ricevono una aggiuntiva. Una penalità 0,08 / 0,05 / 0,025 considera le scelte **di base** delle tre date precedenti, non lo storico delle visite né selezioni ricorsive. Si interviene solo se la scelta corrente ricorre in questa finestra e solo fra candidate entro ±0,08 dalla sua qualità; alla scelta di base resta un bonus 0,03. Una candidata unica resta invariata. Nessuna ulteriore preferenza serale: il cooldown è sufficiente e mantiene limitato l'intervento.

La stessa data/regione produce sempre la stessa scelta, senza `Math.random`, orologio del dispositivo o ordine delle visite. La varietà non può introdurre stelle non idonee. Confronto dell'intero 2026 nelle tre regioni: 21 scelte modificate su 1.095, ripetizioni consecutive 91 → 81 (contate separatamente per regione). Il 3 e il 17 ottobre al Centro resta Aldebaran: non si forza una differenza fra due date distanti due settimane.

Se non ci sono candidate, la card presenta un testo localizzato senza immagine né orari inventati. Antares, per esempio, è esclusa al Nord quando non supera la soglia, ma può comparire al Sud. Il calcolo è memoizzato per data/regione; cambiare lingua non ricalcola la geometria.

## Presentazione

Incisione a sinistra, contenuta integralmente; a destra intestazione discreta, nome grande in IM Fell, costellazione ridotta, racconto in IM Fell 0,85rem su 2–3 righe, poi un'indicazione subordinata come «Sud · Prima dell’alba». Nessuna ellissi o troncamento. Solo la colonna testuale viene riorganizzata.

Le fasce usano il punto medio della raccomandazione reale, per assegnare le finestre a cavallo di una soglia alla porzione prevalente (a parità, fascia successiva):
- Sera: prima delle 22:00 Europe/Rome, nella sera selezionata.
- Notte: dalle 22:00 fino a mezzanotte.
- Dopo mezzanotte: da mezzanotte fino all'inizio della fascia prima dell'alba.
- Prima dell’alba: ultime due ore prima del crepuscolo nautico mattutino, calcolato con astronomy-engine come passaggio ascendente del Sole a −12° nella regione scelta. Ha precedenza sulla classificazione oraria. Non è un orario di levata del Sole.

L'azimut resta quello della migliore altezza astronomica. Per Aldebaran al Centro, il 3 ottobre si legge «Sud · Prima dell’alba», il 17 «Sud · Dopo mezzanotte». La notte mezzogiorno–mezzogiorno non cambia: tooltip e testo accessibile indicano «Notte tra [data completa] e [data completa]», seguita dalle date/ore complete della finestra e dal fuso Europe/Rome. Nessuna data isolata del mattino successivo nella card. Tempi precisi, altezza e durata restano nel risultato astronomico originale.

Sfondi, proporzioni esterne e materiali sono quelli esistenti. Nessuna nuova cornice, texture, luce digitale o alterazione cromatica degli asset.

## Verifiche del prototipo iniziale

- **38 test mirati superati**, lint dei file coinvolti, TypeScript circoscritto e build di produzione riusciti; `git diff --check` verde.
- Test stellari: catalogo, lingue, tutte le sei selezioni naturali, quattro stagioni e tre regioni, notte 23/25 ore, indipendenza da fuso e orologio, rotazione, fallback, rendering. Le fasce consigliate vengono ricontrollate ogni due minuti, più finemente del campionamento applicativo. Confronto indipendente delle posizioni con `DefineStar` usato **soltanto nel processo dei test**, entro 0,02° nelle date campione.
- Confronto prima/dopo: 21 risultati dei pianeti identici, comprese le date del cambio ora. Markup delle prime tre facciate identico al checkpoint iniziale.
- Browser Chrome Beta locale: 1280/1440, light/dark, tutti e sei gli asset con selezioni astronomiche reali; sei lingue a 1440. Nessun overflow, taglio o errore pagina. Dimensioni 718,8×220 a 1280 e 272,3×220 a 1440, invariate fra le facciate.
- Navigazione Luna → Pianeti → Appuntamenti → Stella → Luna, tastiera/focus, quattro indicatori, pianeta selezionato conservato, cambio regione con ricalcolo e movimento ridotto. Fallback verificato con catalogo vuoto controllato nel browser, senza introdurre flag applicativi.
- Archivio reale del 18 settembre: notte del 18, raccomandazione Capella al mattino del 19, data/orario corretti.

Evidenze: `/private/tmp/day-atlas-stars-evidence/`, `/private/tmp/day-atlas-stars-assets.json`, `/private/tmp/day-atlas-star-tests.log`, `/private/tmp/day-atlas-stars-regression.log`, `/private/tmp/day-atlas-stars-build.log`.

## File dell'intervento

Nuovi: `app/components/TavolaDiscoveryStar.tsx`, `lib/discovery-stars.ts`, `lib/star-observation.ts`, `tests/star-observation.test.mts`, `tests/tavola-discovery-star.test.mts`, questa nota e sei WebP.

Adattati: `app/components/TavolaSkyIllustration.tsx`, `app/components/DailyCorrespondencesDesktop.css` (solo nuove regole Stella), `lib/visible-planets.ts` (esposizione minima helper), `lib/translation.ts`, `tests/tavola-sky-illustration.test.mts`, `tests/daily-correspondences-translations.test.mts`.

## Limiti

Sei stelle, non l'intero cielo. Osservabilità geometrica orientativa: meteo, ostacoli e luce urbana non vengono previsti. Coordinate propagate linearmente con precessione/nutazione e rifrazione standard; parallasse, aberrazione annua e orbite dei sistemi multipli non sono modellate: non è uno strumento di puntamento astrometrico di precisione. La griglia di dieci minuti produce orari indicativi.

Verifiche browser automatizzate, non su dispositivi fisici. TypeScript circoscritto esclude soltanto i due file problematici precedenti e lasciati intatti: `tests/language-preference.test.mts` e l'esperimento non versionato `tests/engraved-moon.test.mts`. Mobile, Biglietto, altre card ed export non sono stati modificati né sottoposti a un nuovo audit completo. Tutto rimane locale; nessun commit, push, merge o deploy.

## Revisione editoriale del 18 ottobre 2026

| Prima | Dopo |
|---|---|
| Direzione, data e fascia oraria prima della nota | Racconto prima di una sola indicazione osservativa |
| Note descrittive tecniche | Sei brevi storie dei nomi, fonti esplicite e sei lingue |
| Data isolata del mattino successivo | Contesto della notte nel tooltip, senza data isolata nel testo |
| Rotazione pesata senza memoria editoriale | Penalità moderata sulle tre date nominali precedenti |

File modificati in questa sola iterazione: `app/components/TavolaDiscoveryStar.tsx`, `app/components/DailyCorrespondencesDesktop.css` (quattro regole della sola colonna testuale Stella), `lib/discovery-stars.ts`, `lib/star-observation.ts`, `lib/translation.ts`, `tests/star-observation.test.mts`, `tests/tavola-discovery-star.test.mts`, `tests/daily-correspondences-translations.test.mts`, questa documentazione. Nessun asset o markup delle altre facciate modificato.

- 36 test mirati superati: motore stellare, fasce e confini orari, CET/CEST, determinismo, penalità e candidata singola, presentazione accessibile/localizzata, chiavi di traduzione e regressione della navigazione Cielo. Restano verificate le finestre a risoluzione indipendente di due minuti e le soglie astronomiche originali.
- TypeScript circoscritto, lint pertinente e build di produzione superati. Le due esclusioni TypeScript preesistenti restano quelle sopra documentate. Il primo tentativo di build era rimasto fermo nella sandbox: interrotto e completato con esecuzione autorizzata fuori sandbox; server locale riavviato dopo la build.
- Browser Chrome Beta locale: 3 e 17 ottobre 2026, sei stelle, light/dark, 1280 e 1440 px; sei lingue a 1440. Una prima verifica ha trovato Sirio su quattro righe in IT/EN/ES: testi accorciati senza ridurre il carattere e ricontrollati in tutte le sei lingue light/dark, tutti su tre righe senza overflow o collisione con la navigazione. Le altre note occupano 2–3 righe.
- Dimensioni esterne preservate: 718,8125×220 a 1280, 272,3125×220 a 1440. Navigazione delle quattro facciate, tastiera/focus e movimento ridotto conservati. Dati e immagini provengono dall'implementazione reale; per coprire tutte le lingue/date è stato montato il componente reale in una fixture browser temporanea, senza flag o pagine applicative aggiunte.
- Audit della rotazione su tutte le 365 date del 2026 e tre regioni, contro la formula precedente: 21 differenze e 10 ripetizioni consecutive in meno. Nessuna soglia astronomica modificata.

Evidenze di questa revisione: `/private/tmp/day-atlas-star-editorial-evidence/` (il file `sirius-final.json` sostituisce i sei casi IT/EN/ES light/dark inizialmente troppo lunghi in `checks.json`), `/private/tmp/day-atlas-star-rotation-audit.json`, `/private/tmp/day-atlas-star-editorial-tests.log`, `/private/tmp/day-atlas-star-editorial-build.log`.
