# Archivio curatoriale del Museo

L’archivio associa gli approfondimenti agli `id` già presenti nel catalogo stagionale. Non crea un secondo catalogo. La migrazione `supabase/migrations/20261009120000_create_museum_curatorial_details.sql` crea la persistenza e l’import atomico; l’applicazione non la esegue automaticamente.

## JSON versionato

Il bundle ha questa forma: `schemaVersion` identifica il contratto, mentre `details` contiene da uno a 500 record. Il file d’esempio completo è `docs/examples/museum-curatorial-details.v1.json`.

```json
{
  "schemaVersion": 1,
  "details": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "artworkId": "botticelli-primavera",
      "title": "Un dettaglio",
      "note": "Una nota curatoriale o una descrizione di ciò che si vede.",
      "evidence": "documented",
      "sources": [{ "label": "Scheda museale", "url": "https://museum.example/artwork" }],
      "focus": { "focusX": 0.5, "focusY": 0.5, "radiusX": 0.15, "radiusY": 0.15 },
      "irisRadii": { "radiusX": 0.12, "radiusY": 0.14 },
      "translations": { "EN": { "title": "A detail", "note": "An authored translation." } },
      "referenceImage": { "src": "/images/seasonal/botticelli-primavera.webp", "width": 1800, "height": 1200 },
      "status": "draft",
      "isPrimary": true,
      "origin": "json",
      "contentClass": "documented"
    }
  ]
}
```

`artworkId` must match an existing seasonal-artwork `id`; artist, title, season, and other catalog metadata are deliberately omitted. `id` is a UUID and is the stable upsert key: retain it when revising a detail. `title` (1–180 characters), `note` (1–6000), one to twelve HTTPS `sources`, `evidence`, `focus`, `referenceImage`, `status`, and `contentClass` are required. `evidence` is `documented` or `visual`; `contentClass` is `documented`, `descriptive`, or `insufficient_sources`. A record marked `insufficient_sources` cannot be published.

Focus and optional iris radii are normalized to the referenced image: X and Y positions are in `[0,1]`; radii are greater than zero and at most `0.5`. The optional `sha256` identifies the image bytes when known. `translations` is optional and can contain independently authored `title` and/or `note` fields for `IT`, `EN`, `FR`, `DE`, `ES`, and `PT`. No translations are generated. If a requested language has no translation, the Museum labels the Italian original.

`status` is `draft`, `review`, `published`, or `rejected`. Only a `published` record with `isPrimary: true` is shown as the guided observation, and the database enforces at most one such record per artwork. To replace an active primary in one bundle, include its existing UUID with `status: "draft"` and include the replacement as `published` and primary. The editor previews validation, new rows, updates, unchanged rows, warnings, and errors before the explicit confirmation. Saving is one database transaction; absent records are never deleted. Re-importing the same bundle is an upsert by UUID and creates no duplicates.

`origin` distinguishes `manual`, `json`, and `automated` records; the last value is reserved for a future independent process. `legacy` is reserved for the temporary in-code compatibility fallback and is not accepted in import bundles.

The Editor preview accepts pasted JSON or `.json` files up to 2 MB even when the curatorial table is missing. Persistence remains disabled until the table and the seasonal catalog are available. The Editor API uses existing Editor authorization; the Museum reads only one published primary record for the artwork being opened and never queries Supabase from its animation loop.

## Isolated persistence verification

The SQL migration in this branch has not been applied. To verify persistence, apply it only to a disposable local Supabase stack (or a dedicated non-production project with no production data), then authenticate to the local app as an Editor and import the example. No production credentials or production database should be used for this check. This worktree did not have the Supabase CLI or a local database runtime installed, so transaction execution could not be exercised here; schema, validation, API failure paths, and atomic-RPC wiring are covered by source-level tests.
