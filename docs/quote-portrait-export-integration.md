# Integrazione export Citazione + ritratto — 8 ottobre 2026

## Uso e persistenza

Nell’Editor, accanto alle configurazioni di Santo e Poesia, “Condividi · Citazione + ritratto” mostra la seconda slide. X, Y e Scala hanno valori distinti per Post e Story; il reset centra soltanto il formato selezionato. “Pubblica media e share” salva la composizione della giornata.

La configurazione usa la colonna JSON esistente `editorial_media_overrides.crops.quote_portrait`, indicizzata dalla data:

```json
{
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

## Rendering e fallback

Il ritratto resta quello già risolto per la giornata, con priorità all’override editoriale e controllo dell’identità dell’autore. La prima slide mantiene il rendering esistente, con la sola modifica globale dell’URL stampato.

Prima del compositing, il renderer stima il fondo chiaro da campioni del perimetro, corregge il colore della carta dello scan e neutralizza progressivamente le alte luci. Una ricerca delle aree chiare connesse ai bordi rafforza la pulizia del fondo. Conserva alpha e tratti scuri/colorati; non introduce sfocature, maschere geometriche o vignette. Applica poi il multiply raster sulla carta chiara; in dark mantiene la copertura del disegno usando l’inchiostro avorio già previsto.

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

Questo documento completa il resoconto dei file modificati. Commit e stato remoto sono riportati nella risposta finale.
