# Museo — prototipo di osservazione guidata

Prototipo desktop locale sul branch `feature/museum-guided-observation`, derivato da `origin/main` al commit `14cf650fca467daa6416ca5576932f54087196c4`.

Worktree: `/Users/antonello/.codex/worktrees/museum-guided-observation/taccuino-del-giorno`.
Il checkout originale `/Users/antonello/Progetti/taccuino-del-giorno` conserva la modifica locale a `tests/daily-trace-media.test.mts`. Nessun merge, push, deploy, modifica di produzione o chiamata generativa fa parte di questo prototipo. Nessuna dipendenza aggiunta.

## Avvio e tre giornate

```sh
cd /Users/antonello/.codex/worktrees/museum-guided-observation/taccuino-del-giorno
npm run dev -- --port 3001
```

Le dipendenze del lockfile sono installate nel worktree. `.env.local`, ignorato da Git, è un link alla configurazione del checkout originale; i suoi valori non sono inclusi nei file del prototipo.

| Giorno | Opera | Home locale |
| --- | --- | --- |
| 3 ottobre 2026 | Arcimboldo — L’Automne | [Apri il 3 ottobre](http://localhost:3001/?data=2026-10-03) |
| 7 ottobre 2026 | Millet — Haystacks: Autumn | [Apri il 7 ottobre](http://localhost:3001/?data=2026-10-07) |
| 8 ottobre 2026 | Chase — Gathering Autumn Flowers | [Apri l’8 ottobre](http://localhost:3001/?data=2026-10-08) |

Aprire il Museo tramite la didascalia dell’opera stagionale della Home, poi scegliere **Osserva un dettaglio** accanto alla targhetta. Il collegamento della targhetta al museo rimane un’azione separata.

Per aprire direttamente la sola sala usando la modalità di anteprima già esistente:

```text
http://localhost:3001/?data=2026-10-03&editorSeasonalPreview=1&editorMuseumPreview=1&season=autumn&seasonalArtwork=arcimboldo-lautomne-autumn
http://localhost:3001/?data=2026-10-07&editorSeasonalPreview=1&editorMuseumPreview=1&season=autumn&seasonalArtwork=millet-haystacks-autumn
http://localhost:3001/?data=2026-10-08&editorSeasonalPreview=1&editorMuseumPreview=1&season=autumn&seasonalArtwork=chase-gathering-autumn-flowers
```

L’anteprima esistente nasconde già Download e l’uscita alla Home: usare le Home normali per verificarli.

## Composizione e interazioni

L’azione è disponibile solo con puntatore fine, hover, viewport almeno 1100 × 600 e una composizione geometricamente valida. La larghezza della pagina varia fra 320 e 380 px; vengono misurati anche la sua posizione, l’immagine effettiva e la camera renderizzata. Se il dettaglio non può essere contenuto nell’area libera a sinistra, l’azione non viene mostrata. Immagini sostitutive con lo stesso ID richiedono dati propri: il prototipo controlla anche percorso e dimensioni naturali del WebP.

La camera esistente muove sempre sala, cornice, immagine e targhetta insieme. Il nuovo calcolo lavora nelle coordinate della parete, recuperate dalla trasformazione corrente: avvio da zoom manuale o trascinamento senza riposizionamento istantaneo. L’approccio dura 1000 ms e usa accelerazione/decelerazione dolci; l’ingrandimento è dinamico, fra 1,2 e 3,2, con un limite aggiuntivo per conservare il contesto pittorico.

L’iride è un solo overlay della dimensione dell’immagine, con centro e raggi normalizzati. Il centro è trasparente, il margine è progressivo e l’esterno riceve un’attenuazione nera neutra del 15%. Nessun raster duplicato, filtro, desaturazione o alterazione dei file originali. L’overlay ignora gli eventi del puntatore e segue la stessa camera durante il trascinamento.

La pagina sta fuori dalla camera: carta `#F3EDE3`, testo caldo, IM Fell Regular e titolo IM Fell Italic già caricati dal progetto. Compare con 200 ms di ritardo e 6 px di movimento. I contenuti restano integralmente leggibili, anche con scorrimento della pagina nelle viewport più basse. Le note del prototipo sono in italiano.

Gli stati principali sono `room`, `manual` e `guided`; la dissolvenza di ritorno ha una fase dedicata. **Torna all’opera**, clic sul quadro o primo Escape chiudono l’osservazione e ripristinano esattamente `{ scale: 1, x: 0, y: 0 }`. Il successivo Escape mantiene la normale uscita dal Museo. Il titolo della pagina riceve il focus all’apertura; il ritorno restituisce il focus all’azione, oppure all’uscita/frame se la viewport non è più adatta. Reduced motion elimina le transizioni e il timer di ritorno. Listener, observer, timer e richieste di focus vengono rimossi all’uscita dalla sala/unmount; nella sala normale resta il controllo della geometria necessario per mostrare l’azione.

## Particolari verificati sulle immagini del progetto

Centri e raggi sono misure arrotondate in pixel sui WebP visualizzati, poi normalizzate nel modulo dati. Il test controlla dimensioni e SHA-256 dei master, così un cambiamento futuro richiede una nuova misurazione.

| ID | Master | Centro x,y | Raggi x,y | Tipo di nota |
| --- | --- | --- | --- | --- |
| `chase-gathering-autumn-flowers` | 2400 × 1307 | 1540, 990 | 400, 290 | Documentata: bambina e parasole |
| `millet-haystacks-autumn` | 2400 × 1874 | 1365, 1475 | 280, 265 | Documentata: pecora in primo piano e gregge |
| `arcimboldo-lautomne-autumn` | 1959 × 2400 | 1100, 895 | 200, 245 | Osservazione visiva: fungo/orecchio |

Le note di Chase e Millet parafrasano le descrizioni delle rispettive fonti. La nota di Arcimboldo descrive la forma osservata e non attribuisce un significato simbolico al particolare.

- [National Gallery of Art — Gathering Autumn Flowers](https://www.nga.gov/artworks/157922-gathering-autumn-flowers): descrizione visiva della bambina, del parasole e degli oggetti vicini.
- [The Metropolitan Museum of Art — Haystacks: Autumn](https://www.metmuseum.org/art/collection/search/437097): pascolo dopo il raccolto e disegno preparatorio visibile nei contorni degli animali e dei covoni.
- [Musée du Louvre — L’Automne](https://collections.louvre.fr/ark:/53355/cl010065017): identità dell’opera e teste composte; la descrizione dell’orecchio deriva dall’esame visivo del master locale.

Fonti consultate l’8 ottobre 2026. Catalogo, assegnazioni, immagini e preset delle cinque sale non modificati.

## Esportazione

Pagina, iride e pulsante hanno `data-export-ignore` e vengono rimossi dal clone. Il clone perde anche il modo guidato e la sua classe di transizione; la camera viene normalizzata come già previsto dall’export standard. JPEG/PNG mantengono dimensioni, font, targhetta, cornice, panchina e sfondo della sala. Il download non cambia la camera live. I test verificano il clone durante zoom manuale, osservazione e ritorno in corso; il rendering/download reale resta da provare manualmente.

## File del prototipo

- `components/ui/ParallaxBackground.tsx` — integrazione con la camera, stati, tastiera e azione accanto alla targhetta.
- `components/ui/MuseumRoom.css` — soli stili/animazioni dei nuovi elementi e regola della camera durante l’osservazione.
- `components/ui/MuseumGuidedObservation.tsx` — iride e pagina curatoriale.
- `components/ui/useMuseumGuidedObservation.ts` — misure, disponibilità, ciclo di vita e focus.
- `components/ui/museumRoomExport.ts` — eliminazione dello stato guidato nel clone.
- `lib/museum-guided-camera.ts` — recupero delle coordinate e calcolo deterministico della camera.
- `lib/museum-guided-observation.ts` — tre note, fonti, coordinate e identità dei master.
- `tests/museum-guided-camera.test.mts` — composizione, limiti, viewport e trasformazioni pregresse.
- `tests/museum-guided-observation.test.mts` — date, immagini, dati curatorali e sostituzioni.
- `tests/museum-guided-state.test.mts` — stati, focus, interruzioni, reduced motion e cleanup.
- `tests/museum-room-export.test.mts` — normalizzazione effettiva del clone e preservazione della vista live.
- `docs/museum-guided-observation.md` — questa guida.

## Controlli tecnici

```sh
./node_modules/.bin/tsc --noEmit --incremental false
npm run build
node --test tests/museum-camera.test.mts tests/museum-guided-camera.test.mts tests/museum-guided-observation.test.mts tests/museum-guided-state.test.mts tests/museum-room-export.test.mts tests/seasonal-artwork.test.mts tests/audio-config.test.mts
git diff --check
```

Esito finale: typecheck, build, 41/41 test pertinenti e `git diff --check` superati. Il lint dei nuovi moduli e test è pulito. In `ParallaxBackground.tsx` restano un errore `set-state-in-effect` e un warning `<img>` già presenti in `origin/main`; verificati anche sul sorgente di base, senza modificare la logica estranea. La build emette i warning esistenti di Node (`module.register`) e delle due librerie libvips/Sharp, e si conclude correttamente.

Nessuna verifica visiva automatizzata eseguita. Le prove geometriche non costituiscono una valutazione estetica del risultato renderizzato.

## Prova manuale su localhost

1. Provare le tre giornate a 1440 × 900, 1280 × 720 e 1100 × 650; poi restringere sotto 1100 px. Controllare posizione della targhetta, discrezione dell’azione e assenza dell’azione quando lo spazio non basta.
2. Avviare l’osservazione dalla sala e da zoom manuale/trascinamento. Verificare continuità del movimento, centro dell’iride e leggibilità della pagina; il dettaglio deve restare a sinistra della pagina alla fine dell’approccio.
3. Trascinare la camera durante l’osservazione: cornice, dipinto e iride devono restare agganciati. Tornare all’opera, riaprire prima della fine del ritorno e verificare che la sala torni alla composizione iniziale.
4. Usare Tab, Invio/Spazio ed Escape; controllare il focus all’apertura e al ritorno e il comportamento dei link. Provare anche reduced motion e light/dark.
5. Scaricare JPEG e PNG anche durante l’approccio/ritorno: composizione standard, nessuna pagina/iride/azione e vista live intatta.
6. Verificare apertura/chiusura, audio e parallax della Home. Su mobile e su opere prive di dati la nuova azione deve essere assente e il comportamento esistente invariato. Le cinque sale mantengono il selettore deterministico precedente.

La qualità estetica, il reale download nei browser e la prova fisica su dispositivi restano verifiche manuali dell’utente.
