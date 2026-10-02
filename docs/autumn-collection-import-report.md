# Day Atlas — chiusura autunno 89/89

**Completato: 89 opere autunnali uniche, 23/31/35, nessuna riga bloccata.**
Branch locale: `feature/autumn-collection-complete`, root `/Users/antonello/Progetti/taccuino-del-giorno`.
Nessun commit, push, deploy o scrittura Supabase.

| Periodo | Finestra | Opere uniche |
|---|---|---:|
| Inizio autunno | 09-23 → 10-15 | 23 |
| Pieno autunno | 10-16 → 11-15 | 31 |
| Tardo autunno | 11-16 → 12-20 | 35 |
| Totale | 89 giorni | 89 |

Tutti gli 89 slot del calendario producono l'ID finale approvato, senza ripetizioni. Il 21 dicembre non produce un'opera autunnale. `bruegel-harvesters-autumn` è assente; record e asset della voce estiva `bruegel-harvesters` restano presenti.

## Passaggi di importazione e preservazione

- 29 opere storiche mantenute, incluse tutte le personalizzazioni.
- Primo passaggio: 43 primarie e 4 fallback approvati, 47 record e relativi WebP lasciati intatti durante questa chiusura.
- Secondo passaggio: 13 sostituzioni autorizzate da `day-atlas_autumn_missing13_replacements.json`, negli stessi slot delle righe precedentemente bloccate: 2 inizio, 3 pieno, 8 tardo.

I quattro fallback del primo passaggio restano: Van Gogh, The Mulberry Tree; Munch, Autumn Landscape; Raffaëlli, Street in Asnières; Renoir, Versailles. Nell'audit ogni sostituzione conserva l'identità della richiesta precedente e la motivazione del blocco originale in `replacedBlock`, separata dai metadati effettivi nuovi. Le restanti 47 voci audit sono identiche al primo passaggio.

## Le 13 opere effettivamente importate

| Riga sostituita | Data | Artista e opera | Anno | WebP: pixel | Byte |
|---:|---|---|---|---|---:|
| 4 | 2026-10-05 | Camille Pissarro — The Big Walnut Tree, Autumn Morning, Éragny | 1897 | 2400 × 1992 | 2.039.930 |
| 9 | 2026-10-14 | Vasily Polenov — Golden Autumn | 1893 | 2125 × 1300 | 993.528 |
| 13 | 2026-10-25 | Claude Monet — Autumn on the Seine, Argenteuil | 1873 | 2400 × 1734 | 1.168.836 |
| 19 | 2026-11-06 | Alfred Sisley — Bank of the Seine in Autumn | 1876 | 2400 × 1693 | 1.493.116 |
| 25 | 2026-11-15 | Mary Cassatt — Autumn, Portrait of Lydia Cassatt | 1880 | 1680 × 2400 | 1.270.830 |
| 34 | 2026-11-24 | Gustave Caillebotte — The Small Arm of the Seine in Autumn | ca. 1890 | 1966 × 2400 | 1.755.378 |
| 37 | 2026-11-27 | Edvard Munch — Autumn Colours | 1916–1920 | 2400 × 1690 | 922.034 |
| 42 | 2026-12-02 | Ivan Shishkin — Autumn on Krestovsky Island | 1892 | 1826 × 2400 | 1.050.642 |
| 43 | 2026-12-03 | Edvard Munch — Autumn Ploughing | 1919 | 2400 × 1932 | 596.612 |
| 44 | 2026-12-04 | Ivan Shishkin — Rowan Trees in Autumn | 1892 | 1383 × 2400 | 1.478.012 |
| 45 | 2026-12-05 | Arkhip Kuindzhi — Autumn Mud | 1870 | 2400 × 1597 | 469.694 |
| 46 | 2026-12-06 | Charles-François Daubigny — Autumnal Floodplain Landscape (Herbstliche Aulandschaft) | 1867 | 2400 × 1331 | 1.352.398 |
| 49 | 2026-12-09 | Caspar David Friedrich — Forest in Late Autumn (Wald im Spätherbst) | 1835 | 2400 × 2035 | 1.876.982 |

Artista, titolo, anno, tecnica e collezione sono quelli del nuovo manifest, confrontati con la pagina Commons. Per Munch “Autumn Ploughing” la data nel campo principale della fotografia è giugno 2024: è la data dello scatto; il dipinto resta datato 1919. Le pagine di Shishkin “Autumn on Krestovsky Island” e Kuindzhi non hanno un campo tecnica dettagliato: conservata la tecnica del manifest, senza dichiararla una verifica indipendente di Commons. La licenza CC BY 4.0 di “Autumn Colours” è confermata nei metadati della pagina (Copyright holder / Usage terms / credito richiesto), anche se il riquadro Licensing classifica il dipinto come pubblico dominio.

Tutti i 13 originali sono stati scaricati usando i `direct_image_url` forniti; Content-Type image/jpeg o image/png, decoder reale, rapporto d'aspetto conservato, nessun crop e nessun upscaling. Conversione WebP qualità 88, effort 6, massimo 2400 px. Tutti inferiori a 4.000.000 byte. Ogni hash SHA-256, dimensioni originali/finali, URL di download e hash della pagina verificata sono nell'audit. Nessun nuovo originale sotto 1600 px di lato lungo.

I nuovi record usano `revealPosition` e `postcardPosition` 50% 50%, `ticketAlignment` xMidYMid e `tone` balanced.

## Licenze e crediti

| Opera | Credito e licenza |
|---|---|
| Gustave Caillebotte, The Small Arm of the Seine in Autumn | Didier Descouens / Wikimedia Commons — CC BY-SA 4.0; https://creativecommons.org/licenses/by-sa/4.0/; conversione WebP e riduzione dell’immagine originaria |
| Lodovico Tommasi, La caduta delle foglie | Foto: Francesco Bini — CC BY-SA 4.0 — https://creativecommons.org/licenses/by-sa/4.0/ — ridimensionata e convertita in WebP, senza crop |
| Edvard Munch, Autumn Colours | The Munch Museum — CC BY 4.0; https://creativecommons.org/licenses/by/4.0/; conversione WebP e riduzione dell’immagine originaria; fonte museo: https://foto.munchmuseet.no/ |
| Edvard Munch, Autumn Ploughing | Francesco Bini / Wikimedia Commons — CC BY-SA 4.0; https://creativecommons.org/licenses/by-sa/4.0/; conversione WebP e riduzione dell’immagine originaria |
| Charles-François Daubigny, Autumnal Floodplain Landscape (Herbstliche Aulandschaft) | Österreichische Galerie Belvedere / Wikimedia Commons — CC BY-SA 4.0; https://creativecommons.org/licenses/by-sa/4.0/; conversione WebP e riduzione dell’immagine originaria |

I quattro nuovi file con attribuzione conservano autore, licenza, URL e nota della conversione/riduzione nel catalogo e nei metadati EXIF del WebP. I tre nuovi CC BY-SA 4.0 sono distribuiti con la stessa licenza della fotografia originale. Anche Tommasi mantiene il credito del primo passaggio. Il sistema esistente mostra questi crediti nella didascalia di rivelazione e nelle etichette della Sala Museo; nessuna modifica TSX ulteriore è stata necessaria. I campi EXIF ASCII translitterano i caratteri accentati, mentre il catalogo conserva gli originali Unicode.

Le altre nove sostituzioni sono Public Domain, PD-Art, PDM o CC0 secondo Commons. Fonti cliccabili, licenze e credit specifici sono disponibili nei record e nell'audit.

Resta il limite del primo passaggio: 13 immagini già importate sotto 1600 px, elencate dai record `notes` dell'audit. Non sono state riconvertite o alterate.

## Verifiche finali

- `node scripts/check-autumn-collection.mjs`: **exit 0 senza --allow-incomplete**, 89/89, 23/31/35, zero duplicati/blocchi, ID escluso assente, confronto di tutti gli slot opera/data, file decodificabili sotto 4 MB, hash, metadati e HTTPS validi, crediti/licenze EXIF verificati.
- `node --test tests/seasonal-artwork.test.mts`: 10 test superati, inclusa corrispondenza completa del calendario.
- `npx tsc --noEmit`: superato.
- `npm run build`: superata.
- Lint di catalogo, checker e test: superato. Nei due TSX già modificati nel primo passaggio rimangono tre errori e tre avvisi preesistenti rispetto a HEAD, con gli stessi messaggi; nessun nuovo errore.
- `git diff --check`: superato.
- Confronto catalogo e audit con lo stato 76/89: tutti i 76 record preservati e tutti i 47 hash/byte dei WebP invariati. Altre stagioni inalterate.
- Nessun controllo browser o prova visiva degli export effettuato.

## File modificati

In questo secondo passaggio:

- `lib/seasonal-artwork.ts`: 13 record e inserimento negli slot delle tre rotazioni.
- `tests/seasonal-artwork.test.mts`: conteggi finali e controllo degli 89 ID per data.
- `scripts/check-autumn-collection.mjs`: rafforzati controlli calendario e crediti EXIF, conteggio separato delle sostituzioni.
- `docs/autumn-collection-import.json`: audit aggiornato delle 13 sostituzioni e calendario finale.
- `docs/autumn-collection-import-report.md`: questo report finale.
- `docs/autumn-periods-runtime-patch.sql`: sostituita la patch 21/28/27 con la finale 23/31/35.
- 13 nuovi file `public/images/seasonal/*.webp`, precisamente:
  - `public/images/seasonal/pissarro-big-walnut-autumn-morning-eragny.webp`
  - `public/images/seasonal/polenov-golden-autumn.webp`
  - `public/images/seasonal/monet-autumn-on-seine-argenteuil.webp`
  - `public/images/seasonal/sisley-bank-seine-autumn-1876.webp`
  - `public/images/seasonal/cassatt-autumn-portrait-lydia.webp`
  - `public/images/seasonal/caillebotte-small-arm-seine-autumn.webp`
  - `public/images/seasonal/munch-autumn-colours.webp`
  - `public/images/seasonal/shishkin-autumn-krestovsky-island.webp`
  - `public/images/seasonal/munch-autumn-ploughing.webp`
  - `public/images/seasonal/shishkin-rowan-trees-autumn.webp`
  - `public/images/seasonal/kuindzhi-autumn-mud.webp`
  - `public/images/seasonal/daubigny-autumnal-floodplain-landscape.webp`
  - `public/images/seasonal/friedrich-forest-late-autumn.webp`

Rimangono inoltre le modifiche del primo passaggio a `app/editor/components/SeasonalArtworkEditor.tsx`, `components/ui/ParallaxBackground.tsx` e i suoi 47 WebP. Nessuno degli esperimenti locali preesistenti è stato alterato.

## Patch Supabase finale, NON applicata

`docs/autumn-periods-runtime-patch.sql` ora contiene **23/31/35 e 89 ID unici**. Va applicata soltanto dopo commit/push/deploy del codice e dei 60 nuovi asset. La vecchia patch parziale non è stata eseguita.

Il progetto verificato è `qpfgsfnfyyegeplkdacr`. Patch idempotente: transazione, lock di global, verifica della struttura JSON, merge dei soli `periods.autumn`, update solo se differente. Preserva integralmente `artworks`, altri root key, altri periodi stagionali e proprietà aggiuntive dei tre periodi riconosciuti. Nessuna scrittura remota effettuata; simulazione in sola lettura documentata dopo la verifica finale.

La simulazione SELECT sulla configurazione corrente restituisce **23/31/35**, `artworks_preserved: true`, `other_root_keys_preserved: true` e `other_seasons_preserved: true`. La patch di scrittura non è stata eseguita.
