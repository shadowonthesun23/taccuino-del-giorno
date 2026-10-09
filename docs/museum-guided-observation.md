# Museo — prototipo e rifinitura dell’osservazione guidata

Prototipo desktop locale sul branch `feature/museum-guided-observation`, derivato da `origin/main` al commit `14cf650fca467daa6416ca5576932f54087196c4`.
La rifinitura prosegue dai commit locali `f34570b`, `8605df9`, `cef64e7`, `6bdbee5` e `689ec36`, senza riscriverli o aggiornare il branch da `main`.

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

Aprire il Museo tramite la didascalia dell’opera stagionale della Home, poi scegliere **← Osserva un dettaglio** sulla seconda targhetta. Il collegamento della targhetta principale al museo rimane un’azione separata.

Per aprire direttamente la sola sala usando la modalità di anteprima già esistente:

```text
http://localhost:3001/?data=2026-10-03&editorSeasonalPreview=1&editorMuseumPreview=1&season=autumn&seasonalArtwork=arcimboldo-lautomne-autumn
http://localhost:3001/?data=2026-10-07&editorSeasonalPreview=1&editorMuseumPreview=1&season=autumn&seasonalArtwork=millet-haystacks-autumn
http://localhost:3001/?data=2026-10-08&editorSeasonalPreview=1&editorMuseumPreview=1&season=autumn&seasonalArtwork=chase-gathering-autumn-flowers
```

L’anteprima esistente nasconde già Download e l’uscita alla Home: usare le Home normali per verificarli.

## Composizione e interazioni

L’azione è disponibile solo con puntatore fine, hover, viewport almeno 1100 × 600 e una composizione geometricamente valida. La larghezza della pagina varia fra 340 e 380 px e il suo bordo destro coincide con quello della sala/viewport. Vengono misurati immagine, camera, altezza naturale della pagina e le due targhette. Se il dettaglio non può essere contenuto nell’area libera a sinistra o manca uno spazio leggibile per la pagina, la targhetta resta sulla parete ma il comando non è attivabile. I breakpoint desktop già esistenti continuano a nascondere l’interfaccia guidata su mobile. Immagini sostitutive con lo stesso ID richiedono dati propri: il prototipo controlla anche percorso e dimensioni naturali del WebP.

La camera esistente muove sempre sala, cornice, immagine e targhetta insieme. Il nuovo calcolo lavora nelle coordinate della parete, recuperate dalla trasformazione corrente: avvio da zoom manuale o trascinamento senza riposizionamento istantaneo. L’approccio dura 1000 ms e usa accelerazione/decelerazione dolci; l’ingrandimento è dinamico, fra 1,2 e 3,2, con un limite aggiuntivo per conservare il contesto pittorico.

### Focalizzazione marcata della stanza

La prova corrente agisce soprattutto sul contesto esterno al dipinto. La struttura esistente separa già `.museum-wall-backdrop` (fotografia di parete e pavimento, con i suoi livelli di luce), `.museum-bench-foreground` e `.museum-room-signage` da quadro, cornice e targhette. Il pannello curatoriale è fuori dalla camera. Non serve un nuovo contenitore né duplicare la stanza: i filtri vengono applicati direttamente e soltanto ai tre layer ambientali.

In modalità `guided` ricevono `saturate(0.72) contrast(0.95) brightness(0.38)` e un blur di circa 4 px sullo schermo. Il raggio locale è `4 / cameraPose.scale`, passato come variabile CSS della camera; non ci sono listener o cicli aggiuntivi. Sulla parete il valore di brightness normale è 0,93: il passaggio a 0,38 è una riduzione marcata, non un incremento dell’iride. I filtri entrano/escono in 1000 ms con la stessa curva dolce dell’approccio. Reduced motion mantiene l’effetto statico ed elimina la transizione.

Quadro, cornice, targhetta principale, azione fisica e pagina non appartengono ai layer filtrati: restano nitidi. L’iride interna al dipinto di `689ec36` resta invariata. L’effetto ambientale usa lo stesso controllo desktop di almeno 1100 × 600, hover e puntatore fine; sala normale e zoom manuale mantengono i filtri preesistenti. Il selettore esclude esplicitamente `.is-export-clone`; il clone rimuove già `data-museum-mode`, quindi esporta la stanza standard senza blur o oscuramento guidato.

### Iride e pagina

L’iride è un solo SVG sopra l’immagine, dentro un contenitore che coincide con la superficie pittorica e isola il suo livello dalla cornice. Centri e ingombri usati dalla camera sono invariati. Per Chase i soli raggi visivi restano 330 × 290 px sul master: un’ellisse leggermente orizzontale, con rapporto 1,14. Il parametro opzionale `irisRadii` nel modulo dati resta interno all’ingombro della camera; Millet e Arcimboldo mantengono i propri raggi. La maschera resta trasparente fino al 62% del raggio. La nuova caduta focale continua oltre l’ellisse: distanza/alpha 0,78/0,16, 1/0,52, 1,35/0,8, 1,9/0,94 e 2,6/1. Le distanze sono multipli dei raggi esistenti, non nuove coordinate. Questa coda ampia sostituisce il precedente massimo già raggiunto al bordo dell’ellisse e mantiene più graduale l’arretramento del quadro lontano dal dettaglio.

L’attenuazione nera massima passa dal 40% al 44%, regolabile con `--museum-iris-strength: 0.44` in `MuseumRoom.css`. Prima della velatura scura, un secondo rettangolo nello stesso SVG miscela appena un grigio neutro `#606060`, al massimo al 4% (`--museum-iris-neutral-strength: 0.04`). Entrambi condividono la stessa maschera: il centro resta intatto, mentre lontano dal dettaglio si riducono leggermente saturazione e contrasto. L’alpha complessiva massima è circa 46,2%; la piccola componente grigia evita una semplice caduta verso il nero. Gli attributi SVG mantengono i due valori di fallback anche senza CSS. Nessun raster duplicato, filtro sull’immagine, blur o alterazione dei file originali. L’overlay ignora gli eventi del puntatore e segue la stessa camera durante il trascinamento. La dissolvenza inizia nello stesso aggiornamento React del movimento della camera e dura 1000 ms anche in uscita.

La pagina sta fuori dalla camera: carta `#F3EDE3`, testo caldo, IM Fell Regular e titolo IM Fell Italic già caricati dal progetto. La carta parte interamente oltre il bordo destro, con 48 px aggiuntivi per l’ombra, ed entra in 550 ms dopo un ritardo di 200 ms. In uscita scorre nuovamente a destra e si dissolve in 450 ms. L’ombra è proiettata prevalentemente a sinistra, i due angoli sinistri sono appena arrotondati e il lato destro è privo di interstizio con la parete. Il contenitore esterno non scorre: conserva il rettangolo finale misurato dal calcolo della camera, anche quando la carta è nascosta. Non sono stati aggiunti veli o blur: rimane la sola ombra locale già approvata.

Il posizionamento verticale proietta le due targhette nelle coordinate finali della camera, senza modificarne la posizione sulla parete. Considera solo quelle che intersecano la colonna della pagina, conserva 18 px di distacco e 64 px ai bordi superiore/inferiore per i controlli. Sceglie lo spazio che mantiene più altezza leggibile e, a parità, quello più vicino al centro. La pagina può entrare sopra o sotto le targhette e ridurre la propria altezza usando lo scorrimento interno già previsto; il minimo è 320 px, o l’altezza naturale se inferiore. Se non esiste un intervallo sufficiente, l’attivazione viene rifiutata. Le misure vengono aggiornate al ridimensionamento e ai cambiamenti di dimensione delle targhette. Durante il ritorno la pagina conserva la propria collocazione mentre esce a destra.

Lo scorrimento è ora racchiuso nell’area di lettura interna, con gli stessi padding. Due fade color carta di 28 px restano fermi ai suoi bordi: all’inizio si vede quello inferiore, durante la lettura entrambi, in fondo soltanto quello superiore. Se il testo entra interamente non compaiono. Un chevron di 10 × 7 px nel margine destro, fuori dalla colonna del testo, suggerisce lo scroll solo all’inizio e si dissolve quando la lettura avanza. Nessuna nuova dicitura o traduzione. Il listener è passivo e aggiorna soltanto un attributo locale quando cambia lo stato; il ResizeObserver rileva sia area visibile sia contenuto. Le sottoscrizioni vengono rimosse alla chiusura. Fades e chevron appartengono alla stessa pagina animata ed esclusa dall’export.

La seconda targhetta riutilizza larghezza, finitura, riflessi, ombre e viti della prima, con altezza adattiva più contenuta. È montata ogni volta che l’opera dispone di un dettaglio curatoriale, anche quando la funzione è attiva o lo spazio non basta. In questi casi usa `aria-disabled` e viene esclusa dalla sequenza Tab, senza cambiare materiale o opacità. Entrambe le targhette appartengono alla stessa camera: possono uscire naturalmente dall’inquadratura durante lo zoom. La freccia precede il testo, il testo può andare su due righe e il focus rimane visibile. Comando, eyebrow, indicazione del tipo di nota e ritorno sono localizzati tramite `t()`/`lib/translation.ts` in IT, EN, FR, DE, ES e PT. Titoli, note curatorali e fonti restano esattamente quelli del prototipo; titolo e nota conservano `lang="it"` anche quando l’interfaccia usa un’altra lingua.

Gli stati principali sono `room`, `manual` e `guided`; la dissolvenza di ritorno ha una fase dedicata. **Torna all’opera**, clic sul quadro o primo Escape chiudono l’osservazione e ripristinano esattamente `{ scale: 1, x: 0, y: 0 }`. Il successivo Escape mantiene la normale uscita dal Museo. Il titolo della pagina riceve il focus all’apertura; il ritorno restituisce il focus all’azione, oppure all’uscita/frame se la viewport non è più adatta. Reduced motion elimina le transizioni e il timer di ritorno. Listener, observer, timer e richieste di focus vengono rimossi all’uscita dalla sala/unmount; nella sala normale resta il controllo della geometria necessario per abilitare l’azione.

## Diagnosi della targhetta e dell’iride

La scomparsa della targhetta ha una causa diretta nel CSS di `8605df9`: `.museum-gallery-room[data-museum-mode='guided'] .museum-observation-trigger` imposta `visibility: hidden`. Inoltre il JSX richiede `observationDetail && canObserveDetail`, quindi una geometria non disponibile può smontare l’oggetto. La correzione elimina la regola di occultamento e rende il montaggio dipendente solo dal dettaglio; disponibilità e stato guidato regolano esclusivamente l’attivazione. Posizione, materiale e sistema di coordinate della parete restano invariati.

Per l’iride, il codice precedente e il rendering React in Node confermano montaggio, stato attivo condiviso, `opacity: 1`, ordine dei livelli e coordinate normalizzate. Il gradiente CSS con due raggi percentuali era sintatticamente valido e non usava `mask-image`. La nuova prova dell’utente dimostra però che la precedente spiegazione basata sul contrasto debole non bastava: l’aumento al 24% non ha risolto l’invisibilità percepita. I test precedenti verificavano struttura e sintassi, senza misurare i pixel prodotti. Senza riprodurre quella sessione nel browser, non è possibile attribuire con certezza il problema residuo a una specifica causa di compositing.

Nel commit `cef64e7` il gradiente di sfondo è stato sostituito con un disegno SVG esplicito: maschera alpha radiale in coordinate normalizzate e un contenitore isolato sulla sola immagine. I test rasterizzano l’SVG realmente restituito dal componente nei tre formati delle opere, controllando centro con alpha zero, gradazione monotona e intensità regolabile, incluso il fallback senza CSS. Nella versione focale verificano anche il risultato sopra un colore sintetico: centro originale, attenuazione esterna, lieve desaturazione e riduzione del contrasto. Non costituiscono una verifica del compositing o dell’estetica nel browser.

Il motore e il calcolo della camera, durata/easing, note, coordinate e percorso di esportazione non cambiano. L’hook aggiunge la misura delle targhette e l’adattamento verticale della pagina; il calcolo esistente continua a lasciare l’intera ellisse a sinistra della pagina, con il margine di sicurezza già previsto.

La successiva prova manuale dell’utente conferma che l’iride è percepibile e la targhetta resta nella scena. Questa rifinitura conserva il sistema SVG funzionante: regolarizza i soli raggi visivi di Chase e la distribuzione radiale, aggiungendo test sui pixel lungo dodici direzioni dello stesso contorno ellittico. Il movimento della camera non usa `irisRadii` e resta identico.

## Particolari verificati sulle immagini del progetto

Centri e raggi sono misure arrotondate in pixel sui WebP visualizzati, poi normalizzate nel modulo dati. Il test controlla dimensioni e SHA-256 dei master, così un cambiamento futuro richiede una nuova misurazione.

| ID | Master | Centro x,y | Raggi camera x,y | Tipo di nota |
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

Pagina, iride e pulsante hanno `data-export-ignore` e vengono rimossi dal clone. Il clone perde anche il modo guidato e la sua classe di transizione; la camera viene normalizzata come già previsto dall’export standard. I filtri ambientali sono regole CSS del solo modo guidato ed escludono i clone, non stili inline da ripulire. JPEG/PNG mantengono dimensioni, font, targhetta, cornice, panchina e sfondo della sala. Il download non cambia la camera live. I test verificano il clone durante zoom manuale, osservazione e ritorno in corso, includendo la permanenza dei tre layer ambientali senza filtri inline; il rendering/download reale resta da provare manualmente.

## File del prototipo

- `components/ui/ParallaxBackground.tsx` — integrazione con la camera, stati, tastiera e azione accanto alla targhetta.
- `components/ui/MuseumRoom.css` — soli stili/animazioni dei nuovi elementi e regola della camera durante l’osservazione.
- `components/ui/MuseumGuidedObservation.tsx` — iride e pagina curatoriale.
- `components/ui/useMuseumGuidedObservation.ts` — misure, disponibilità, ciclo di vita e focus.
- `components/ui/useMuseumObservationScroll.ts` — stati di lettura e sottoscrizioni locali per fade/chevron.
- `components/ui/museumRoomExport.ts` — eliminazione dello stato guidato nel clone.
- `lib/museum-guided-camera.ts` — recupero delle coordinate e calcolo deterministico della camera.
- `lib/museum-observation-layout.ts` — proiezione delle targhette e scelta dello spazio verticale leggibile per la pagina.
- `lib/museum-guided-observation.ts` — tre note, fonti, coordinate e identità dei master.
- `lib/translation.ts` — sole cinque nuove etichette dell’interfaccia nelle sei lingue.
- `tests/museum-guided-camera.test.mts` — composizione, limiti, viewport e trasformazioni pregresse.
- `tests/museum-guided-observation.test.mts` — date, immagini, dati curatorali e sostituzioni.
- `tests/museum-guided-state.test.mts` — stati, focus, interruzioni, reduced motion e cleanup.
- `tests/museum-guided-presentation.test.mts` — rendering React effettivo, pixel alpha della maschera SVG, collegamento dello stato, permanenza e aspetto della targhetta, localizzazione e sistemi di coordinate; nessun browser.
- `tests/museum-observation-layout.test.mts` — intervalli liberi, altezza adattiva, proiezione della camera e matrice dei tre formati sulle viewport desktop.
- `tests/museum-observation-scroll.test.mts` — inizio/intermedio/fondo, overflow assente, resize, soglie e cleanup degli indicatori.
- `tests/museum-room-export.test.mts` — normalizzazione effettiva del clone e preservazione della vista live.
- `docs/museum-guided-observation.md` — questa guida.

## Controlli tecnici

```sh
./node_modules/.bin/tsc --noEmit --incremental false
npm run build
node --test tests/museum-camera.test.mts tests/museum-guided-camera.test.mts tests/museum-guided-observation.test.mts tests/museum-guided-state.test.mts tests/museum-guided-presentation.test.mts tests/museum-observation-layout.test.mts tests/museum-observation-scroll.test.mts tests/museum-room-export.test.mts tests/seasonal-artwork.test.mts tests/audio-config.test.mts
git diff --check
```

Il prototipo iniziale ha superato typecheck, build e 41/41 test pertinenti; la prima rifinitura ne ha superati 45/45. Questa correzione ha superato typecheck, build, 55/55 test pertinenti e `git diff --check`, includendo permanenza della targhetta, pixel dell’iride, posizionamento della pagina e ritorno quando manca spazio sufficiente. Il lint dei moduli e test modificati è pulito, eccetto in `ParallaxBackground.tsx`: restano un errore `set-state-in-effect` e un warning `<img>` identici per regola, gravità e riga sorgente al commit `8605df9`. La logica estranea non viene modificata. Il confronto dei selettori/declarazioni CSS conferma che targhetta principale, viti, cornice e parete mantengono gli stili di `8605df9`. I warning esistenti di Node e delle due librerie libvips/Sharp non impediscono la build e non richiedono cambiamenti di dipendenze.

Nessuna verifica visiva automatizzata eseguita. Le prove geometriche non costituiscono una valutazione estetica del risultato renderizzato.

La rifinitura di ellisse e scroll ha superato typecheck, build, 60/60 test pertinenti, lint dei file modificati e `git diff --check`. I cinque test aggiuntivi coprono forma visiva separata dalla camera, struttura degli indicatori e comportamento dello scroll. I test sui pixel includono inoltre l’uniformità alpha lungo il contorno ellittico, senza browser.

La micro-rifinitura verso la vignettatura focale ha superato gli stessi controlli e 60/60 test, aggiornando i test di presentazione esistenti per verificare anche la coda esterna e la miscela neutra. Camera, pagina, targhette, dati, export e breakpoint non sono modificati.

La prova marcata sulla stanza ha superato typecheck, build, 61/61 test pertinenti e `git diff --check`. Il nuovo test verifica selettori dei layer, esclusione di quadro/pagina/targhette, raggio compensato a tre ingrandimenti, filtro CSS valido e guardie desktop/export. Il test del clone conserva anche parete/pavimento, panca e segnaletica. Il lint dei test modificati è pulito; in `ParallaxBackground.tsx` restano soltanto l’errore `set-state-in-effect` e il warning `<img>` identici per regola, gravità e riga sorgente a `689ec36`.

## Prova manuale su localhost

1. Provare le tre giornate a 1440 × 900, 1280 × 720 e 1100 × 600/650; poi restringere sotto 1100 px. Controllare che le due targhette condividano larghezza e finitura; provare le sei lingue e verificare l’a capo completo del comando. Sul desktop la targhetta deve restare presente anche quando lo spazio non basta, con comando non attivabile. Sotto i breakpoint l’interfaccia guidata resta nascosta come prima.
2. Avviare l’osservazione dalla sala e da zoom manuale/trascinamento. Verificare continuità del movimento, centro dell’iride e sua persistenza dopo l’approccio; il dettaglio deve restare a sinistra della pagina. La targhetta non deve dissolversi o essere rimossa: può uscire dall’inquadratura solo con la camera. La pagina deve entrare dal bordo destro sopra o sotto le targhette, riducendo l’altezza e consentendo lo scorrimento se necessario. Valutare la coda focale ampia, l’attenuazione massima del 44% e la velatura neutra del 4% anche sui particolari più scuri di Millet e Arcimboldo. I due parametri CSS permettono prove estetiche indipendenti senza cambiare la camera.
   La prova principale corrente è l’arretramento della stanza: verificare calo di luce immediatamente riconoscibile e blur ambientale di circa 4 px, con quadro, cornice, targhette e pagina nitidi. Alla chiusura la sala deve recuperare progressivamente il proprio aspetto, senza salti. Valutare la resa sulle cinque ambientazioni e durante il trascinamento.
   Per Chase valutare l’ellisse più raccolta su bambina e parasole. Quando la pagina è scrollabile, verificare fade inferiore e chevron all’inizio, entrambi i fade durante la lettura e soltanto quello superiore in fondo. Controllare che nessun indicatore compaia quando il contenuto entra interamente e che il chevron resti fuori dal testo.
3. Trascinare la camera durante l’osservazione: cornice, dipinto e iride devono restare agganciati. Tornare all’opera, riaprire prima della fine del ritorno e verificare che la sala torni alla composizione iniziale.
4. Usare Tab, Invio/Spazio ed Escape; controllare il focus all’apertura e al ritorno e il comportamento dei link. Provare anche reduced motion e light/dark.
5. Scaricare JPEG e PNG anche durante l’approccio/ritorno: composizione standard, nessuna pagina/iride/azione e vista live intatta.
6. Verificare apertura/chiusura, audio e parallax della Home. Su mobile e su opere prive di dati la nuova azione deve essere assente e il comportamento esistente invariato. Le cinque sale mantengono il selettore deterministico precedente.

La qualità estetica, il reale download nei browser e la prova fisica su dispositivi restano verifiche manuali dell’utente.
