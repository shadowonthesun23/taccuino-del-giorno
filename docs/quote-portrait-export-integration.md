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

## Rendering e fallback

Il ritratto resta quello già risolto per la giornata, con priorità all’override editoriale e controllo dell’identità dell’autore. La prima slide mantiene il rendering esistente, con la sola modifica globale dell’URL stampato.

Prima del compositing, il renderer stima il fondo chiaro da campioni del perimetro, corregge il colore della carta dello scan e neutralizza progressivamente le alte luci. Una ricerca delle aree chiare connesse ai bordi rafforza la pulizia del fondo. Conserva alpha e tratti scuri/colorati; non introduce sfocature, maschere geometriche o vignette. Applica poi il multiply raster sulla carta chiara; in dark mantiene la copertura del disegno usando l’inchiostro avorio già previsto.

Firma in Jane Austen e footer compatto su due righe, con marchio, data, URL principale e sigillo. Posizione, firma e footer rispettano le aree sicure Post/Story. L’anteprima usa la seconda PNG del medesimo endpoint che genera i download; JPEG e PNG usano la stessa elaborazione.

Ritratto assente, corrotto o non recuperabile: viene esportata la sola citazione e compare un messaggio coerente nell’Editor e nella finestra Condividi.

## URL nelle immagini

I footer raster usano `getCanonicalBaseUrl()`. I watermark DOM/canvas che già omettevano il protocollo usano `getCanonicalSiteLabel()`, derivato dalla stessa utility. Nessun percorso della giornata o query string nelle scritte esportate. Link funzionali, manifest, navigazione e testo di condivisione conservano gli indirizzi delle singole giornate.

## Verifiche

- Build di produzione riuscita; typecheck e `git diff --check` riusciti.
- Suite focalizzata: **150/150**. Copre persistenza autorizzata con database simulato, isolamento delle date, Post/Story indipendenti, anteprima/export identici, footer, pulizia degli scan, fallback, firma e PNG/JPEG.
- Confronto raster con il commit iniziale `09a46a3`: **32 configurazioni / 44 immagini** di Citazione, Poesia, Bibbia, Parola e Santo, Post/Story e Light/Dark. Ogni pixel decodificato esterno alla riga URL coincide con il baseline. Snapshot aggiornati dopo questo confronto.
- Suite estesa export/editor/social: **351/368**, con **17 errori preesistenti** riprodotti sul commit iniziale: 11 in Poesia, 5 in Bibbia, 1 in Parola (aspettative storiche su PNG/default JPEG e layout/paginazione).
- Lint completo: **5 errori e 31 warning**, stesso risultato sul commit iniziale. Errori esistenti in NotebookHome, SeasonalArtworkEditor (2), ParallaxBackground e loading-notebook.test; nessun nuovo errore introdotto.
- Nessun test visivo browser o dispositivo eseguito: verifica estetica finale affidata all’utente. Nessuna scrittura sul database reale durante i test.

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
- [tests/public-urls.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/public-urls.test.mts)
- [tests/share-api.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/share-api.test.mts)
- [tests/share-metadata.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/share-metadata.test.mts)
- [tests/share-quote-portrait.test.mts](/Users/antonello/Progetti/taccuino-del-giorno/tests/share-quote-portrait.test.mts)

Questo documento completa il resoconto dei file modificati. Commit e stato remoto sono riportati nella risposta finale.
