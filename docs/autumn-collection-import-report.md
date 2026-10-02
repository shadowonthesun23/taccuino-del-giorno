# Day Atlas — master autunnali puliti

Branch: `fix/autumn-clean-artwork-masters`, base `main` aggiornata al merge `90f3b04`.

**23 early-autumn / 31 full-autumn / 35 late-autumn — 89/89 opere uniche.**
Quattro modifiche completate. **Osslund invariato per decisione esplicita dell'utente**, dopo verifica che il TIFF Commons, il master IIIF e le quattro immagini pubblicate dal Nationalmuseum per l’opera 23420 contengono la cornice. Nessuna di queste fotografie è stata croppata.

## Fonti e file effettivi

| Opera | Fonte finale | Originale px | WebP px | Byte | Licenza |
|---|---|---:|---:|---:|---|
| Edvard Munch — Autumn Ploughing | [Fonte](https://commons.wikimedia.org/wiki/File:Edvard_Munch_-_Autumn_Ploughing_-_NG.M.01863_-_National_Museum_of_Art,_Architecture_and_Design.jpg) | 10386 × 7847 | 2400 × 1813 | 1492790 | CC BY 4.0 |
| Caspar David Friedrich — Forest in Late Autumn (Wald im Spätherbst) | [Fonte](https://commons.wikimedia.org/wiki/File:Caspar_David_Friedrich_-_Wald_im_Sp%C3%A4therbst.jpg) | 2536 × 2037 | 2400 × 1928 | 930340 | Public Domain / PD-Art |
| Arkhip Kuindzhi — Autumn Mud | [Fonte](https://commons.wikimedia.org/wiki/File:Kuindzhi_The_autumn_slush.jpg) | 1000 × 624 | 1000 × 624 | 110986 | Public Domain / PD-Art |
| Winslow Homer — Autumn | [Fonte](https://www.nga.gov/artworks/66420-autumn) | 2565 × 4096 | 1503 × 2400 | 627118 | CC0 1.0 |
| Helmer Osslund — Hösten / Autumn (invariato) | [Fonte](https://commons.wikimedia.org/wiki/File:Helmer_Osslund_-_Autumn_-_Google_Art_Project.jpg) | 3816 × 2389 | 2400 × 1503 | 1036260 | Public Domain / PD-Art |

Per ogni file SHA-256:

- `munch-autumn-ploughing`: `f7c5b4fae8f0d035a9bab5e1890b1a002ab0e448851dd618233809dcc7bcd91c`
- `friedrich-forest-late-autumn`: `559f35c472545c32f5919fb2c28f368893aea767d94015c654600b32e5f8d29c`
- `kuindzhi-autumn-mud`: `b8a7529b5a07be0f127c90d7ddbcbc93ea48c3241ea85d6be21e04401a99875e`
- `homer-autumn-1877`: `0fc7f6993f3e98dca5f9386b97458da0640b2c44676794bb70941f2ed0745c8c`
- `osslund-hosten-autumn`: `11e3dea15a0c46db7544491901eceb1b8274aa7497a481057bc05851bb49c1a7`

Gli URL dei file originali realmente scaricati, Content-Type, dimensioni, byte e hash sono in `docs/autumn-collection-import.json`, `items[].image`. Il master precedente resta documentato mediante hash e URL in `masterRevision`.

Munch: master digitale ufficiale del Nasjonalmuseet, inventario NG.M.01863, fornito tramite Commons. Il credito precedente Francesco Bini è stato rimosso dal record e dal nuovo WebP. Il credito attuale è National Museum of Art, Architecture and Design / Nasjonalmuseet, CC BY 4.0, con link alla licenza e nota della conversione/riduzione in catalogo ed EXIF; la didascalia di rivelazione e la Sala Museo usano il sistema di attribuzione già presente.

Friedrich: riproduzione frontale The Yorck Project della stessa opera, 1835, Angermuseum, verificata su Commons come PD-Art. Preferita alla precedente fotografia di esposizione.

Kuindzhi: **1872**, confermato dalla [scheda del Russian Museum](https://rmgallery.rusmuseumvrm.ru/ru/5379), che specifica anche olio su tela. La pagina istituzionale espone una riproduzione ma non termini espliciti di riuso: usata l'alternativa Commons PD richiesta. Commons riporta 1870; prevale la data della fonte museale. Originale 1000 × 624: **nessun upscaling**, limite di risoluzione dichiarato.

Homer: master scaricato direttamente dall'API NGA tramite il download della [scheda Autumn](https://www.nga.gov/artworks/66420-autumn), inventario 1985.64.22, anno 1877, olio su tela, National Gallery of Art, Washington. La scheda dichiara l'immagine libera e in pubblico dominio; la [politica Open Access NGA](https://www.nga.gov/terms-and-notices) rilascia questi file CC0. Credito di cortesia conservato nel catalogo.

I quattro file sono stati **ispezionati visivamente**, originali ridotti per visualizzazione: solo dipinto, senza cornice, passepartout o parete. Conversione dall'originale con sharp, qualità 88 / effort 6, lato lungo massimo 2400, senza estrazione/crop né ingrandimento. Tutti i 89 asset attivi sono leggibili e sotto 4.000.000 byte. Nessun controllo browser del sito o degli export effettuato.

## Rotazione e ambito

`tommasi-la-caduta-delle-foglie` rimosso dal catalogo autunnale e dalla rotazione; `homer-autumn-1877` occupa **esattamente lo stesso slot**, decima voce di late-autumn, 25 novembre. Gli altri 88 ID di rotazione e le loro date sono invariati.

Tutti gli 85 record autunnali fuori dall'ambito delle quattro modifiche sono identici a main. Osslund conserva metadati, asset e hash. Le altre stagioni sono identiche. Nessuna modifica a posizioni, allineamenti, tone o personalizzazioni delle tre opere con master sostituito.

Verificato con ricerca globale che Tommasi non ha altri riferimenti applicativi fuori dal catalogo/rotazione/audit. Il vecchio WebP Tommasi è conservato come asset inattivo per reversibilità; il suo credito non è più in alcun record autunnale attivo. L'audit conserva l'identità della richiesta originaria come traccia storica.

## Verifiche

- `node scripts/check-autumn-collection.mjs`: exit 0, 23/31/35, 89/89, zero duplicati, Bruegel autunnale escluso, Tommasi escluso, Homer nello slot corretto, Kuindzhi 1872, tutti gli slot opera/data e hash validi.
- `node --test tests/seasonal-artwork.test.mts`: **11 test superati**.
- `npx tsc --noEmit`: superato.
- `npm run build`: superata, 49 pagine generate.
- ESLint mirato, confrontato con main sui tre file di codice modificati: nessun errore o avviso nuovo.
- `git diff --check`: superato.
- Confronto dei record fuori ambito, altre stagioni, hash Osslund e corrispondenza SQL/catalogo: superato.

## File modificati e SQL

- `lib/seasonal-artwork.ts`
- `docs/autumn-collection-import.json`
- `docs/autumn-collection-import-report.md`
- `docs/autumn-periods-runtime-patch.sql`
- `scripts/check-autumn-collection.mjs`
- `tests/seasonal-artwork.test.mts`
- `public/images/seasonal/munch-autumn-ploughing.webp`
- `public/images/seasonal/friedrich-forest-late-autumn.webp`
- `public/images/seasonal/kuindzhi-autumn-mud.webp`
- `public/images/seasonal/homer-autumn-1877.webp` (nuovo)

La patch SQL mantiene 23/31/35 e sostituisce soltanto l'ID Tommasi con Homer rispetto alla versione su main. Preserva tutti gli override `artworks`, le altre stagioni e root key tramite la stessa transazione idempotente. **Non applicata**: usare soltanto dopo merge/deploy production. Supabase production conserva al momento il precedente ID Tommasi finché la patch non verrà applicata.

Nessuna PR, merge, deploy manuale o scrittura Supabase in questo passaggio. Commit/push sul branch autorizzati dopo i controlli; Vercel genera automaticamente la preview.
