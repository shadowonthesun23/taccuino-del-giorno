# Museum room assets

The initial room and walnut reference were generated with the built-in Imagegen tool on 2026-09-09; no runtime image-generation service or new dependency. Museum shells are imagined gallery materials, not photographs of the source museum. The current gold reference was supplied separately for local review. The original artwork, metadata and museum link remain independent DOM content. WebP encoding uses the existing Sharp dependency.

## Files

- `public/images/museum-room-sage.webp` — 1536 × 1024, 91,590 bytes.
- `public/images/museum-room-ivory-oak.webp` — architectural shell for `ivory`.
- `public/images/museum-room-blue-limestone.webp` — architectural shell for `blue`.
- `public/images/museum-room-sienna-parquet.webp` — architectural shell for `terra`.
- `public/images/museum-room-mineral-stone.webp` — architectural shell for `mineral`.
- `public/images/museum-frame-walnut.webp` — 1254 × 1254, 223,278 bytes. Original alternative, retained unchanged.
- `public/images/museum-frame-gold-neoclassical.webp` — 1254 × 1254. Current gold reference, retained unchanged.
- `public/images/museum-frame-gold/` — eight derived WebP crops: four transparent corners and four repeatable rails. These render the current gold reference without stretching its ornament.
- `public/images/museum-frame-sage-contemplativa.webp` — 2048 × 2048 photographic Sage master, with eight matching crops in `public/images/museum-frame-sage-contemplativa/`. Original rounded moulding and olive-sprig corners; no pearl pattern. Production details and ImageGen prompt: [Sage master](museum-frame-sage-contemplativa.md).

## Room presets

`lib/museum-rooms.ts` defines the room presets (`id`, `imageUrl`, `wallColor`, `frameId`, `active`). The five active rooms remain in order: `sage`, `ivory`, `blue`, `terra`, and `mineral`. Each preset references its local WebP shell, fallback wall color and requested frame variant.

The room selects its architectural shell and requests its own frame. Artwork, bench, plaque, CSS lighting, camera, zoom/pan and export controls remain separate. Keep the same composition and geometry for every new shell; the existing desktop/mobile background sizing and position apply to all presets.

Selection uses a stable hash of `museum-room:${dataIso}:${artworkId}` over active presets. The same date/artwork selects the same room in the home, editor preview and mobile, independently of language or render count. One active preset always selects that room; no active presets falls back to Sage. Missing date/artwork inputs use empty strings, never the runtime clock. Adding or reordering active presets can remap dates; keep the list order stable once published.

`ParallaxBackground` sets `--museum-room-image` and `--museum-room-color` on the room root. CSS defaults to Sage when these properties are absent. Export already reads the resolved backdrop `background-image`, embeds it as a data URL and retains the root's inline variables in its clone, so it exports the selected shell without a separate selection step. To extend the collection, add a matching local asset and an active preset to the array.

## Five-frame infrastructure: original gold active in every room

**All five rooms currently use the approved `gold-neoclassical` reference.** Every individual variant has `active: false` in `lib/museum-frames.ts`. Sage retains its complete master, all eight crops and measured geometry, but is disabled. The other four definitions also retain `asset: null`. `resolveMuseumFrame` uses the gold fallback whenever a definition is inactive or lacks its asset. The five assigned variant IDs, room order and deterministic selection remain intact. No frame thickness, shadow, gold geometry or image pixels are changed by this temporary switch.

| Room | Requested frame | Master path | Individual design |
| --- | --- | --- | --- |
| Sage | `sage-contemplativa` · La Contemplativa — prepared, inactive | `public/images/museum-frame-sage-contemplativa.webp` | Matte burnished antique gold; soft rounded moulding; new olive-sprig corner reliefs; gentle aged patina. |
| Ivory | `ivory-nobile` · La Nobile | `public/images/museum-frame-ivory-nobile.webp` | Warm champagne gold; two fine neoclassical moulding levels; small geometric and stylised foliage corners; clean, luminous gilding. |
| Blue | `blue-aristocratica` · L’Aristocratica | `public/images/museum-frame-blue-aristocratica.webp` | Pale, slightly cool desaturated gold; straight profile with a fine central groove; sober architectural corners; controlled satin reflections. |
| Terra | `terra-pittorica` · La Pittorica | `public/images/museum-frame-terra-pittorica.webp` | Aged honey and amber gold; gently convex profile; more articulated small vegetal corner ornaments; patina and incised shadows. |
| Mineral | `mineral-rarefatta` · La Rarefatta | `public/images/museum-frame-mineral-rarefatta.webp` | Pale desaturated gold with warm grey undertones; thin mostly smooth profile; minimal incised corners; soft powdery satin finish. |

Only the Sage path currently exists; the other four paths are planned deliverables. Each original must be independently generated or composed, with its own profile and ornament, using the current gold as the dimensional reference. Prepare individual images rather than a contact sheet or recolours.

### Graphic production contract

- Prefer a square 1536–2048 px master, perfectly frontal and orthographic, with outer edges touching the image edges. The renderer also supports rectangular masters with measured geometry.
- Preserve a slender visual rail close to the gold reference (roughly 7.5–9% of the original canvas per side). The browser thickness stays at the current approved desktop/mobile scale; do not make the moulding visually wider to compensate for sparse ornament.
- Supply an empty, rectangular, transparent or flat neutral opening. No painting, glass, lettering, surrounding room, exterior margin or baked external drop shadow.
- Keep each distinctive ornament within a measurable corner region. Leave long, quiet rail sections beyond those corners, with consistent lighting, moulding alignment and repeatable bead rhythm if present. Avoid middle-of-rail medallions and regularly repeated large ornaments.
- Use restrained physical highlights and credible matte/satin metal texture. Keep the illumination direction compatible with the existing gold reference. The five profiles and corner designs must differ visibly, not only their colour.

### Per-asset measurements and activation

Every completed definition receives its own `MuseumFrameAsset`:

- `imageUrl`: the original full-frame image, retained for inspection and restoration.
- `partsBaseUrl`: a dedicated public directory containing `top-left.webp`, `top-right.webp`, `bottom-right.webp`, `bottom-left.webp`, `top.webp`, `right.webp`, `bottom.webp`, `left.webp`.
- `geometry.width` / `height`: exact source dimensions.
- `geometry.aperture`: source-pixel `left`, `top`, `right`, `bottom` coordinates of the opening; `right` and `bottom` are exclusive boundaries.
- `geometry.cornerSize`: square crop large enough to contain all four ornaments at their original proportions.
- `geometry.blendSize`: a short plain section beyond the ornaments, used only to blend the corner ends into the rails.
- `geometry.rails`: individually measured `start` / `end` coordinates along each quiet rail, excluding corners and matching the texture/bead phase at tile boundaries. Do not copy the gold coordinates into a different design.

`scripts/prepare-museum-frame.mjs` reads this same registry, checks the source dimensions and crop bounds, removes the corner aperture, and writes the eight WebP pieces using the existing Sharp dependency. It refuses pending definitions before writing any files. Optional `--manifest asset.json` reads a `MuseumFrameAsset` JSON file for preparation while the runtime definition remains pending; activate the registry only after the original and all eight pieces are ready.

```sh
# Inspect the existing reference without changing its files:
node scripts/prepare-museum-frame.mjs gold-neoclassical --check

# Prepare a pending variant from its measured manifest without activating it:
node scripts/prepare-museum-frame.mjs ivory-nobile --manifest /tmp/ivory-frame-asset.json
```

Complete source, measurements and crops as one local change; set the definition's `asset` only when all eight pieces exist and their joins have been reviewed. Keep `active: false` until the variant is explicitly selected for use. Setting `active: true` on a completed definition replaces the fallback only for its assigned room; no React duplication, date remapping or CSS selector per room is needed. Future visual acceptance must include vertical, square, horizontal, panoramic and small paintings, on desktop and mobile.

### Rendering, export and alternatives

The root carries `data-museum-room`, `data-museum-frame-requested` and `data-museum-frame`, so the actual fallback is inspectable without adding technical UI. `getMuseumFrameCssVariables` supplies eight image URLs and independent top/right/bottom/corner ratios. A single scale, based on the left rail, preserves the original proportions of all pieces. Four fixed corners sit above naturally repeating rails; long rails are never stretched or rounded. CSS retains the existing gold defaults when these variables are absent.

`museumRoomExport.ts` embeds the frame's resolved `background-image` as well as legacy `border-image-source`. The clone retains the selected variables. PNG and JPEG therefore share the exact resolved frame, without a second selection step or external image dependency.

To return a room to the approved gold, set its frame definition's `active` to `false`, retaining its `asset`, all measurements and files. This is the current state of every variant, including Sage. The untouched walnut original remains an alternative: its previous CSS recipe was `border: var(--museum-frame-rail) solid #463124` and `border-image: url('/images/museum-frame-walnut.webp') 14.3% 14.3% 16.5% / 1 / 0 stretch`, with `background: #382e24`. Restoring that older material requires a deliberate local CSS switch; no walnut asset is overwritten or deleted.

## Final generation prompts

### Room

Use case: photorealistic-natural. Production asset for an elegant interactive museum room on a website, NOT a UI mockup. Create a very high resolution wide landscape architectural photograph of an EMPTY intimate historic European art gallery wall, perfectly frontal camera, symmetrical quiet composition. Entire upper 84 percent is a continuous flat matte muted dark sage olive-grey mineral plaster wall, refined very fine tactile plaster with subtle broad pigment variations, no stains or cracks. Bottom 16 percent is realistic warm smoked oak herringbone parquet in correct eye-level perspective receding to a fine understated dark wood skirting board at 84 percent height. Tiny returns of perpendicular walls only at far left and far right edges for architectural depth. Soft warm gallery lighting descends from ABOVE just left of center, broad gentle wash across central wall, gradual falloff to edges but all material remains visible, no black voids, no dramatic circular halo. Understated photographic realism, premium conservation gallery, quiet and restrained. CRITICAL: wall entirely empty, NO paintings NO frames NO plaques NO people NO text NO lamps visible NO benches NO ropes NO windows NO doors. We will place the real interactive artwork separately in code. Do not add any objects. Landscape 3:2 or wider.

### Original walnut reference

Use case: product-mockup. Production texture asset for a responsive museum picture frame (CSS nine-slice border image). Square canvas. Precisely frontal orthographic photograph of an EMPTY antique walnut museum picture frame with a very fine aged gold inner slip. Frame outer edges EXACTLY meet all four canvas edges with NO exterior margin. All four frame rails occupy exactly 12 percent of image width, leaving a square EMPTY solid neutral gray opening from x12% to88%, y12% to88%. Beautiful restrained rounded wood moulding, rich dark walnut grain along each rail (horizontal top/bottom, vertical left/right), four accurate 45-degree miter joints, subdued patina not distressed, thin warm gilded liner around inner opening. Light from upper left, delicate physical highlights on moulding and shadows within its recesses. True photographic material quality, no drawing no bevel-filter plastic. NO picture NO painting NO glass NO text NO furniture NO extra objects. Entire gray center is blank and will be discarded by code. Symmetrical consistent rail thickness. Square format.

## Layout and accessibility

The source skirting is at approximately 74% height, so the architectural image is displayed at 112% height to place it around 83% of the viewport. Portrait mobile crops the room horizontally without squeezing its architecture. Landscape mobile places the label next to the painting. The original artwork is never generated, repainted, tinted, or embedded into the shell. The room is a layered photographic scene, not a navigable 3D model.

Frame shadows derive from a shared depth variable and an upper-left lighting direction. Reduced-motion disables room transitions. Opening focuses the exit; closing restores the trigger; the hidden home is inert. Esc first exits zoom, then the room. Museum links remain accessible.

The adjacent paintings have been removed. A single `museum-camera` contains wall, floor, frame and small flush-mounted label; only this shared parent is transformed during approach and drag. The room does not fade to black, the label does not disappear, and moving the mouse without dragging does nothing. Camera offsets are bounded to prevent empty space outside the room. The fixed exit remains outside the camera. The `museum-camera.test.mts` tests cover framing, mobile approach, bounds and invalid geometry.
