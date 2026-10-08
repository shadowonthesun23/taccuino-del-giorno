# Integrazione export Citazione + ritratto — 8 ottobre 2026

## Uso e persistenza

Nell’Editor, accanto alle configurazioni di Santo e Poesia, “Condividi · Citazione + ritratto” mostra la seconda slide. X, Y e Scala hanno valori distinti per Post e Story; il reset centra soltanto il formato selezionato. “Pubblica media e share” salva la composizione della giornata.

La configurazione usa la colonna JSON esistente `editorial_media_overrides.crops.quote_portrait`, indicizzata dalla data:

```json
{
  "blendMode": "multiply",
  "darkPreset": "normal",
  "post": { "imageOffsetX": 12, "imageOffsetY": -7, "imageScale": 1.4 },
  "story": { "imageOffsetX": -21, "imageOffsetY": 16, "imageScale": 1.8 }
}
```

Il salvataggio conserva crop, impostazioni del Santo e della Poesia. I salvataggi dei soli media che omettono la configurazione non cancellano quella pubblicata. Nessuna migrazione. Home riceve i valori tramite `/api/oggi`; il renderer sceglie automaticamente il formato corretto. La finestra Condividi conserva la scelta opzionale “Citazione + ritratto”, senza controlli di posizionamento.

## Integrazione firma tipografica / caricata

La firma segue ora il limite inferiore dei tratti visibili del ritratto, escludendo i margini bianchi dello scan. Lo spazio predefinito tra disegno e blocco firma è di 24 px; il footer conserva la composizione approvata e almeno 64 px di separazione dalla firma. Questo evita che la firma rimanga ancorata al footer quando il ritratto occupa meno spazio, soprattutto in Story.

Nello stesso pannello dell’Editor si può scegliere “Firma tipografica · Jane Austen” oppure “Firma caricata”. L’upload riusa la preparazione delle immagini editoriali, conserva la trasparenza in PNG e limita il lato maggiore a 1200 px e l’immagine codificata a 200.000 caratteri. Gli altri upload mantengono il comportamento precedente. X, Y e Scala firma sono indipendenti per Post e Story; Y regola la distanza sotto il ritratto, mantenendo la separazione dal footer. Sono disponibili reset della posizione e rimozione della firma.

La configurazione aggiunge `signature` nello stesso oggetto `quote_portrait`: `mode` (`typographic` o `uploaded`), `imageUrl` e `positions.post` / `positions.story`, con gli stessi campi `imageOffsetX`, `imageOffsetY`, `imageScale` del ritratto. L’immagine è condivisa dai due formati, mentre le posizioni sono distinte. Il normale pulsante “Pubblica media e share” salva anche la firma. Nessun nuovo archivio, endpoint o schema; nessun controllo aggiunto alla finestra Condividi.

Una firma assente, rimossa, non decodificabile, vuota o non recuperabile ripristina automaticamente il nome in Jane Austen, conservando il ritratto. L’anteprima mostra la stessa seconda slide generata per l’export. La prima slide e il footer sono invariati rispetto al commit approvato `d15275b`.

## Upload firma e fusione del ritratto

Il controllo di upload resta un file input nativo, con etichetta e testo di aiuto associati. Il pulsante nativo ha fondo, bordo, area minima di 44 px e stati hover, focus e disabilitato coerenti con il pannello. Conserva l’accesso da tastiera e accetta PNG, JPEG/JPG e WebP. Le firme non trasparenti riusano la pulizia del fondo chiaro già presente nel renderer; anche i JPEG/WebP con carta leggermente colorata espongono la texture originale tra i tratti. Firme vuote o corrotte mantengono il fallback Jane Austen.

“Fusione del ritratto · Light” offre tre modalità, salvate in `quote_portrait.blendMode` per la giornata. Il valore è condiviso dai due formati, senza modificare le rispettive posizioni:

- **Moltiplica** (`multiply`), default light anche per giornate senza impostazione: conserva esattamente il rendering chiaro approvato.
- **Normale** (`normal`): compositing con i colori originali e alpha, neutralizzando il fondo chiaro prima di sovrapporre il disegno.
- **Scurisci** (`darken`): conserva soltanto i segni più scuri della carta, con la stessa neutralizzazione del fondo.

Valori mancanti o non riconosciuti ricadono su Moltiplica in light. La modalità riguarda soltanto il ritratto: firma, footer, impaginazione, X/Y/Scala e prima slide conservano il comportamento approvato. L’anteprima continua a usare il medesimo renderer dell’export, senza controlli aggiunti alla finestra Condividi.

## Pipeline dedicata al ritratto dark

Il dark sceglie un trattamento indipendente da `blendMode`, salvato nello stesso oggetto editoriale come `quote_portrait.darkPreset`. La scelta vale per Post e Story. Giorni senza un preset, o con valori non validi, usano **Normale**, il nuovo default più conservativo. Le posizioni, la firma e il footer restano unici; non sono stati aggiunti slider o un secondo sistema compositivo.

- **Normale** (`normal`): conserva colori e ordine dei toni della sorgente, comprimendoli nella gamma calda della carta scura; nessuna estrazione di contorni.
- **Disegno chiaro** (`chalk`): trasferimento monocromatico caldo, con curva tonale non lineare adattata alla densità dei segni.
- **Incisione morbida** (`engraving`): base monocromatica leggermente ammorbidita e approfondimento locale dei tratti scuri. Non usa gradienti assoluti, che illuminerebbero entrambi i lati del contorno.
- **Automatico dark** (`auto`): sceglie Normale per sorgenti colorate o con ombre dense, Disegno chiaro per matita tenue, Incisione morbida per gli altri disegni. Può quindi coincidere con un preset manuale: non è una quarta intensità.

Dopo la pulizia comune dello scan, il modulo `portrait-dark.server.ts` distingue il fondo chiaro connesso al perimetro dalle alte luci racchiuse nel disegno. Il fondo esterno diventa trasparente, mentre le zone chiare interne al volto restano presenti: eliminarle lasciava vuoti scuri e favoriva l’aspetto radiografico. Una lieve attenuazione verso l’interno evita aloni esterni, senza maschere geometriche. La preparazione precede il crop di X/Y/Scala; i limiti geometrici continuano a essere misurati sul disegno originale, quindi la composizione non cambia al variare del preset.

L’ipotesi dell’inversione controllata è implementata in Disegno chiaro come densità `D = 1 − luminanza`, normalizzata sul percentile 95 dei segni e poi ribilanciata con `1 − √D` nella gamma calda. L’output conserva l’ordine positivo dei toni: occhi e capelli originali scuri restano più scuri delle alte luci del volto. Questa curva cambia la distribuzione dei mezzi toni, non soltanto la luminosità dell’output precedente. Normale evita questo trattamento artistico; Incisione morbida aggiunge una risposta spaziale distinta.

La segmentazione segue i segni esistenti: un contorno aperto può lasciare una zona chiara collegata al fondo e quindi trasparente; la trasparenza originale dei PNG resta rispettata. Non viene ricostruito semanticamente il volto e non vengono inventati tratti. I test misurano ordine tonale positivo, colore, curva dei mezzi toni, dettaglio locale e adattamento alla sorgente. Confermano la correzione tecnica dei casi critici sintetici, **non dimostrano un miglioramento estetico universale sui ritratti reali**. Come concordato, tale valutazione resta all’utente, senza test visivi browser. Il default Normale è la scelta prudente perché conserva più struttura della sorgente.

**Retrocompatibilità:** Contorni è rimosso dal selettore e dall’enum editoriale. Il vecchio valore `contours` viene normalizzato in `normal` nella lettura pubblica, nel payload di condivisione e nei salvataggi editoriali successivi. Gli altri identificativi salvati restano validi; il trattamento viene aggiornato. Nessuna migrazione SQL o scrittura massiva.

## Rendering e fallback

Il ritratto resta quello già risolto per la giornata, con priorità all’override editoriale e controllo dell’identità dell’autore. La prima slide mantiene il rendering esistente, con la sola modifica globale dell’URL stampato.

Prima del compositing, il renderer stima il fondo chiaro da campioni del perimetro, corregge il colore della carta dello scan e neutralizza progressivamente le alte luci. Una ricerca delle aree chiare connesse ai bordi rafforza la pulizia del fondo. Questa preparazione conserva alpha e tratti scuri/colorati e non introduce maschere geometriche o vignette. In light applica poi la fusione approvata; soltanto il ritratto dark attraversa la nuova pipeline locale. La firma caricata conserva il compositing approvato.

Firma in Jane Austen e footer compatto su due righe, con marchio, data, URL principale e sigillo. Posizione, firma e footer rispettano le aree sicure Post/Story. L’anteprima usa la seconda PNG del medesimo endpoint che genera i download; JPEG e PNG usano la stessa elaborazione.

Ritratto assente, corrotto o non recuperabile: viene esportata la sola citazione e compare un messaggio coerente nell’Editor e nella finestra Condividi.

## URL nelle immagini

I footer raster usano `getCanonicalBaseUrl()`. I watermark DOM/canvas che già omettevano il protocollo usano `getCanonicalSiteLabel()`, derivato dalla stessa utility. Nessun percorso della giornata o query string nelle scritte esportate. Link funzionali, manifest, navigazione e testo di condivisione conservano gli indirizzi delle singole giornate.

## Verifiche dell’integrazione iniziale

- Build di produzione riuscita; typecheck e `git diff --check` riusciti.
- Suite focalizzata: **150/150**. Copre persistenza autorizzata con database simulato, isolamento delle date, Post/Story indipendenti, anteprima/export identici, footer, pulizia degli scan, fallback, firma e PNG/JPEG.
- Confronto raster con il commit iniziale `09a46a3`: **32 configurazioni / 44 immagini** di Citazione, Poesia, Bibbia, Parola e Santo, Post/Story e Light/Dark. Ogni pixel decodificato esterno alla riga URL coincide con il baseline. Snapshot aggiornati dopo questo confronto.
- Suite estesa export/editor/social: **351/368**, con **17 errori preesistenti** riprodotti sul commit iniziale: 11 in Poesia, 5 in Bibbia, 1 in Parola (aspettative storiche su PNG/default JPEG e layout/paginazione).
- Lint completo: **5 errori e 31 warning**, stesso risultato sul commit iniziale. Errori esistenti in NotebookHome, SeasonalArtworkEditor (2), ParallaxBackground e loading-notebook.test; nessun nuovo errore introdotto.
- Nessun test visivo browser o dispositivo eseguito: verifica estetica finale affidata all’utente. Nessuna scrittura sul database reale durante i test.

## Verifiche dell’integrazione firma

- **171/171 test pertinenti**: firma trasparente nei due temi e formati, X/Y/Scala, fallback, PNG/JPEG e ZIP, persistenza nella configurazione esistente, isolamento delle date, upload asincrono e cambio giornata, anteprima/export, Share modal e limiti delle richieste.
- Confronto con `d15275b`: prima slide identica byte per byte; geometria e pixel del footer identici in Post/Story e Light/Dark.
- Build di produzione, typecheck, lint dei file modificati e `git diff --check` riusciti.
- Nessun controllo visivo browser o dispositivo, come richiesto; nessuna scrittura sul database reale.

## Verifiche dell’integrazione upload e fusione

- **181/181 test pertinenti**: input nativo con etichetta, stili del pulsante e focus; PNG/JPEG/WebP, fondo chiaro, alpha e fallback; metodi di fusione distinti, default e sanitizzazione; persistenza autorizzata con database simulato, isolamento delle date e conservazione delle posizioni; anteprima/export identici per tutte le modalità in Post/Story e Light/Dark.
- Confronto raster con `99d4f9d`: prima slide, geometria, firma e footer invariati nei quattro casi formato/tema. In light l’intera seconda slide è identica; in dark cambia soltanto l’inchiostro del ritratto.
- Typecheck, build di produzione, lint mirato e `git diff --check` riusciti.
- Nessun controllo visivo browser o dispositivo: aspetto finale del pulsante e resa editoriale dark da verificare personalmente dall’utente, come concordato. Nessuna scrittura sul database reale.

## Verifiche della pipeline dark dedicata precedente (339da89)

- **185/185 test pertinenti**: separazione Light/Dark, default e sanitizzazione, persistenza nello stesso JSON con database simulato, quattro preset distinti su un ritratto illustrato, alpha/fondo chiaro, matita tenue, tratti sottili e campiture nere. Nei casi critici testati i segni restano leggibili, i neri uniformi non diventano masse luminose e i pixel del ritratto non scuriscono la carta.
- Anteprima/export identici per ogni preset dark e blend light, nei due formati; PNG/JPEG verificati.
- Confronto con `cc929a9` su **24 configurazioni** (tre blend, due formati, due temi, firma tipografica/caricata): prima slide, geometria, firma e footer identici; tutte le seconde slide light identiche byte per byte.
- Typecheck, build di produzione, lint mirato e `git diff --check` riusciti.
- Nessun test visivo browser o dispositivo; nessuna scrittura sul database reale.

## Verifiche della razionalizzazione dark

- **188/188 test pertinenti**, typecheck, build di produzione, lint mirato e `git diff --check` riusciti.
- Tre trattamenti manuali distinti verificati su campioni multitonali e colorati: conservazione cromatica, curva non lineare e risposta locale; selezione automatica verificata su tre tipi di sorgente.
- Normale disponibile e persistente nello stesso JSON; Contorni assente dalla UI, con migrazione sicura verificata attraverso Home, richiesta pubblica e salvataggio editoriale con database simulato.
- Confronto con `339da89` su **24 configurazioni**: prima slide, geometria, firma tipografica/caricata e footer identici; tutte le seconde slide light identiche byte per byte.
- L’anteprima riceve gli stessi PNG del renderer export per tutti i preset, Post e Story. Nessun controllo aggiunto alla finestra Condividi.

## File interessati

- [app/api/editor/restore/route.ts](/Users/antonello/Progetti/taccuino-del-giorno/app/api/editor/restore/route.ts)
- [app/api/editorial-media/route.ts](/Users/antonello/Progetti/taccuino-del-giorno/app/api/editorial-media/route.ts)
- [app/api/oggi/route.ts](/Users/antonello/Progetti/taccuino-del-giorno/app/api/oggi/route.ts)
- [app/components/AuthorExportCard.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/components/AuthorExportCard.tsx)
- [app/components/Card.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/components/Card.tsx)
- [app/components/DailyCorrespondences.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/components/DailyCorrespondences.tsx)
- [app/components/DailyPostcard.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/components/DailyPostcard.tsx)
- [app/components/NotebookHome.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/components/NotebookHome.tsx)
- [app/components/ReadingExportCard.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/components/ReadingExportCard.tsx)
- [app/components/SaintExportCard.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/components/SaintExportCard.tsx)
- [app/components/SocialStories.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/components/SocialStories.tsx)
- [app/editor/components/QuotePortraitEditor.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/editor/components/QuotePortraitEditor.tsx)
- [app/editor/components/shareRevealEditor.module.css](/Users/antonello/Progetti/taccuino-del-giorno/app/editor/components/shareRevealEditor.module.css)
- [app/editor/components/ShareRevealPreview.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/editor/components/ShareRevealPreview.tsx)
- [app/editor/page.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/editor/page.tsx)
- [app/opengraph-image-shared.tsx](/Users/antonello/Progetti/taccuino-del-giorno/app/opengraph-image-shared.tsx)
- [app/social/instagramCarouselExport.ts](/Users/antonello/Progetti/taccuino-del-giorno/app/social/instagramCarouselExport.ts)
- `components/share/QuotePortraitControls.tsx` — rimosso; controlli trasferiti nell’Editor.
- [components/share/ShareDialog.module.css](/Users/antonello/Progetti/taccuino-del-giorno/components/share/ShareDialog.module.css)
- [components/share/ShareDialog.tsx](/Users/antonello/Progetti/taccuino-del-giorno/components/share/ShareDialog.tsx)
- [components/share/SharePrimitives.ts](/Users/antonello/Progetti/taccuino-del-giorno/components/share/SharePrimitives.ts)
- [components/share/ShareRevealFooter.ts](/Users/antonello/Progetti/taccuino-del-giorno/components/share/ShareRevealFooter.ts)
- [components/ui/ParallaxBackground.tsx](/Users/antonello/Progetti/taccuino-del-giorno/components/ui/ParallaxBackground.tsx)
- [lib/editorial-media.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/editorial-media.ts)
- [lib/editorial-image-upload.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/editorial-image-upload.ts)
- [lib/public-urls.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/public-urls.ts)
- [lib/share/portrait-ink.server.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/share/portrait-ink.server.ts)
- [lib/share/portrait-dark.server.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/share/portrait-dark.server.ts)
- [lib/share/quote-portrait-render.server.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/share/quote-portrait-render.server.ts)
- [lib/share/quote-portrait.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/share/quote-portrait.ts)
- [lib/share/quote.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/share/quote.ts)
- [lib/share/request.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/share/request.ts)
- [lib/share/types.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/share/types.ts)
- [lib/social/instagram-story.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/social/instagram-story.ts)
- [lib/types.ts](/Users/antonello/Progetti/taccuino-del-giorno/lib/types.ts)
- [tests/author-export-card.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/author-export-card.test.mts)
- [tests/editorial-share-preview.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/editorial-share-preview.test.mts)
- [tests/editorial-share-reveal.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/editorial-share-reveal.test.mts)
- [tests/editorial-signature-upload.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/editorial-signature-upload.test.mts)
- [tests/public-urls.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/public-urls.test.mts)
- [tests/share-api.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/share-api.test.mts)
- [tests/share-metadata.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/share-metadata.test.mts)
- [tests/share-quote-portrait.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/share-quote-portrait.test.mts)
- [tests/share-portrait-blend.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/share-portrait-blend.test.mts)
- [tests/share-portrait-dark.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/share-portrait-dark.test.mts)

Questo documento completa il resoconto dei file modificati. Commit e stato remoto sono riportati nella risposta finale.
