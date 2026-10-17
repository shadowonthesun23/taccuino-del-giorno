# Appuntamenti celesti — catalogo locale 2026

La terza facciata desktop legge un catalogo editoriale selettivo, non un calendario astronomico completo. Nessuna API, chiave o consultazione web avviene durante il rendering.

## Dati e responsabilità

- `lib/celestial-events-2026.ts`: 16 appuntamenti, titoli e note in sei lingue, provenienza, criterio di verifica, intervalli e visibilità per Milano/Roma/Palermo.
- `lib/celestial-events.ts`: selezione e formattazione; nessuna dipendenza dall'orologio del dispositivo.
- `TavolaCelestialEvent.tsx`: sola presentazione, dentro la terza facciata già gestita dal contenitore Cielo.

I campi `verification` e `visibilityEvidence` documentano i fatti adottati. `description` contiene testo editoriale originale e non aggiunge orari o promesse di osservabilità. `peakUtc` è il massimo astronomico, non un consiglio sull'ora migliore di osservazione. Gli istanti di opposizione restano nel catalogo ma non sono mostrati, perché poco utili all'osservatore. I massimi meteorici sono indicativi e contrassegnati con ≈. Non viene inventato un orario per gli eventi datati soltanto al giorno.

Le date sono civili Europe/Rome; gli istanti conservati in UTC vengono convertiti con Intl, inclusi CET/CEST. Le notti attraversano esplicitamente due date. Per esempio il massimo nominale delle Leonidi del 17 novembre alle 23:45 UT cade alle 00:45 CET del **18 novembre**: la card mostra la notte 17–18 novembre. Le Orionidi sono invece datate al 21 ottobre, senza attribuire un'ora o una notte esatta non disponibili nella fonte.

## Fonti

1. **IMO, Meteor Shower Calendar 2026**, Jürgen Rendtel, IMO INFO(3-25). [URL originale](https://imo.net/files/meteor-shower/cal2026.pdf), [copia pubblicata dall'autore](https://www.researchgate.net/publication/393092133_2026_IMO_Meteor_Shower_Calendar). Al momento della verifica il sito IMO rimandava a una pagina di ripristino: il collegamento della card usa la copia dell'autore e il catalogo conserva entrambi gli URL. Adottati i nove sciami principali o editorialmente significativi elencati nel catalogo; non vengono aggiunti sciami deboli per riempire mesi vuoti. Riferimenti a pagine e incertezze presenti in ciascun record.
2. **NASA, Eclipses During 2026**: [circostanze e massimi UT](https://eclipse.gsfc.nasa.gov/OH/OH2026.html). Solo le due eclissi **lunari**, 3 marzo e 28 agosto. Nessuna eclissi solare usa l'asset lunare.
3. **NASA/JPL, What's Up June 2026**: [Venere–Giove il 9 giugno](https://www.jpl.nasa.gov/videos/whats-up-june-2026/). Conferma anche [NASA APOD 12 giugno](https://science.nasa.gov/image-article/apod-2026-june-12-venus-and-jupiter-conjunction-from-avebury/). La data è verificata, la finestra osservativa delle singole città no: visibilità locale dichiarata da verificare.
4. **astronomy-engine 2.1.19**, già installato: [SearchRelativeLongitude](https://github.com/cosinekitty/astronomy/tree/master/source/js#SearchRelativeLongitude), con longitudine relativa 0 per le opposizioni di Giove, Nettuno, Saturno e Urano. Gli istanti sono memorizzati e ricalcolati nei test, non cercati nel rendering. Equator/Horizon verifica le condizioni geometriche nelle tre città e la visibilità delle eclissi.

## Visibilità

Quattro stati distinti: osservabile, limitata/condizionata, non osservabile, locale non verificata. La stessa categoria può avere stati diversi per regione; i record attuali coincidono nei tre stati regionali quando le condizioni geometriche sono comuni. Non si introducono differenze geografiche fittizie.

- Giove e Saturno all'opposizione: sopra l'orizzonte al buio nelle notti verificate; osservabilità geometrica, non garanzia meteorologica.
- Urano e Nettuno: condizionata all'uso di strumenti ottici.
- Sciami: condizionata a buio, altezza del radiante e luce lunare, come documentato dall'IMO. Nessuna previsione di meteo o numero di meteore locali.
- 3 marzo: Luna sotto l'orizzonte in tutte e tre le città durante l'intervallo penombrale NASA, campionato ogni tre minuti nei test.
- 28 agosto: fase parziale iniziale sopra l'orizzonte, massimo con Luna a circa 3,5–4,7°, fine sotto l'orizzonte. Serve un orizzonte occidentale libero; non si promette l'osservazione completa.
- Congiunzione del 9 giugno: finestra locale non verificata.

Le **occultazioni sono rinviate**: manca un tracciato locale verificato con contatti per le tre città. Il WebP è pronto ma non è associato a eventi inventati. L'illustrazione è sempre simbolica della categoria e non ricostruisce la configurazione reale.

## Selezione

1. Evento il cui intervallo include il giorno selezionato; priorità deterministica se più eventi coincidono.
2. Primo evento successivo nel mese selezionato.
3. Primo evento nel mese immediatamente successivo.
4. Fallback se non ci sono dati: nessun salto a mesi lontani o ricorrenza automatica nel 2027.

Il mese successivo è calcolato con calendario UTC per i soli valori date-only, senza introdurre mezzanotti locali ambigue. Il criterio resta lo stesso consultando una giornata storica. Un catalogo selettivo può quindi avere fallback anche quando esistono eventi astronomici non ancora catalogati.

## Asset

Cinque originali in `~/Downloads/day-atlas-eventi-celesti/eventi/`, lasciati intatti. Solo WebP finali in `public/images/sky/events/`: 512×512, qualità 92, alphaQuality 100, ridimensionamento contain senza ritaglio. Alpha confrontato con l'originale ridimensionato: differenza massima 0 per tutti e cinque. Controllo su fondi chiari e scuri, soggetti interi.

| Categoria | WebP, byte |
|---|---:|
| meteor-shower | 102.446 |
| conjunction | 85.450 |
| lunar-eclipse | 82.842 |
| opposition | 119.152 |
| occultation | 96.728 |
| Totale | 486.618 |

PNG originali: 10.773.577 byte. Risparmio complessivo: circa 95,5%.

## Manutenzione e test

Per aggiungere un evento verificare prima data, conversione locale e copertura geografica; conservare fonte e metodo nel record, quindi aggiungere un caso di test. Non estendere gli anni per semplice ricorrenza.

`node --test tests/celestial-events.test.mts tests/tavola-celestial-event.test.mts tests/tavola-sky-illustration.test.mts tests/daily-correspondences-translations.test.mts`

Questi test controllano catalogo, selezione storica e mensile, notti, DST, localizzazione, tipo dell'asset, visibilità e istanti riproducibili con astronomy-engine. I test della Luna e dei pianeti rimangono separati. Il rendering Social e il Biglietto non ricevono questa nuova facciata.

## Verifica dell'integrazione locale

36 test verdi includendo anche `tests/tavola-moon-phase.test.mts` e `tests/visible-planets.test.mts`. Build di produzione completata con successo. Lint dei file coinvolti e `git diff --check` verdi. TypeScript circoscritto verde: esclusi soltanto il problema già noto in `tests/language-preference.test.mts` e l'esperimento locale non versionato `tests/engraved-moon.test.mts`, lasciati intatti.

Browser Chrome Beta locale a 1280/1440, light/dark: evento del giorno, prossimo nel mese, mese successivo, assenza di dati, notte esplicita, eclissi non visibile e congiunzione con visibilità locale non verificata. Verificate anche le traduzioni delle composizioni più lunghe in EN/FR/DE/ES/PT, il caricamento delle immagini, focus, frecce nelle due direzioni e movimento ridotto. I casi storici non presenti nei contenuti editoriali sono stati montati come fixture del componente reale, senza alterare il catalogo o i dati della giornata.

Archivio reale del 18 settembre: prossimo appuntamento Nettuno il 26 settembre, regione Palermo conservata dalla facciata Pianeti. Dopo Luna → Pianeti → Appuntamenti → Pianeti il pianeta selezionato resta attivo. Il markup delle due facciate precedenti è identico al checkpoint prima dell'intervento; soltanto la navigazione comune passa da due a tre pagine.

Dimensioni Cielo dopo il caricamento: 718,8×220 px a 1280; 272,3×220 px a 1440, identiche passando fra le facciate e al prototipo precedente. Nessuna verifica su dispositivi fisici o nuovo audit delle altre card.

File preesistenti toccati da questa integrazione: `TavolaSkyIllustration.tsx`, `DailyCorrespondences.tsx` (solo passaggio della data), `DailyCorrespondencesDesktop.css` (solo nuove regole della terza facciata), `lib/translation.ts`, `tests/tavola-sky-illustration.test.mts`, `tests/daily-correspondences-translations.test.mts`. Nuovi file: catalogo, selettore, `TavolaCelestialEvent.tsx`, i due test dedicati, questa nota e cinque WebP.

Evidenze locali in `/private/tmp/day-atlas-events-final-evidence/`; log test `/private/tmp/day-atlas-events-tests.log` e build `/private/tmp/day-atlas-events-build.log`. Il branch sperimentale rimane locale: nessun commit, push, merge o deploy.
