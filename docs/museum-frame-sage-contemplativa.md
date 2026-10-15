# Sage — La Contemplativa

Original photorealistic frame, currently disabled and retained for future review. All five rooms use the approved gold reference. Generated with the built-in ImageGen tool, then recomposed photographically from its actual corner and rail pixels. No recolouring of the approved gold, no CSS/SVG frame substitute, no pearls, and no other room variant generated.

## Production and resolution

ImageGen returned a native 1254 × 1254 photograph, including after the geometric correction. Its original olive-sprig reliefs and softly rounded profile were retained. To meet the requested master geometry without stretching the ornaments, four corners and four quiet rail sections were assembled at their native detail scale on a 1504px square. That complete photograph was resized once, uniformly by 2048/1504 (1.3617021277), to the delivered 2048 × 2048 master. The opening was normalised to a flat rectangular grey aperture. The master is therefore a 2048px photographic composition from a 1254px generated source, not a claim of native 2048px AI detail.

- Master: `public/images/museum-frame-sage-contemplativa.webp`.
- Aperture (exclusive right/bottom): left 155, top 159, right 1894, bottom 1864.
- Rail thicknesses: left 155 px (7.568%), top 159 px (7.764%), right 154 px (7.520%), bottom 184 px (8.984%).
- Corners: 300 × 300 px, with a 32px plain blend zone beyond the vegetal relief.
- Repeatable rail crops: top 671..1611; right 628..1634; bottom 513..1468; left 538..1578. All exclude the ornaments.
- Eight runtime WebP pieces: `public/images/museum-frame-sage-contemplativa/`.

The independent new design uses small olive sprigs with lanceolate leaves and buds, a broad softly rounded moulding and fine recessed fillets. Long rails contain only photographic patina and the continuous moulding profile. All pieces use one scale, with no stretching or round-fit repetition. The display rail width remains the approved responsive width.

The eight pieces were prepared with `scripts/prepare-museum-frame.mjs sage-contemplativa --manifest /tmp/sage-frame-asset.json` while the Sage runtime definition was still null. Sage was tested locally after every piece decoded and its dimensions were verified, then disabled again at the user's request. Its definition now retains the complete `asset` and `active: false`; the other four variants are also inactive and have no original asset yet. To enable Sage for a future review, explicitly set only its `active` to true. Keep the master, measurements and crops intact when disabling it again.

## Final ImageGen correction prompt

The initial generation followed the Sage design brief with no existing gold image supplied as a reference. This was the exact final ImageGen edit prompt, applied to that newly generated Sage photograph before photographic recomposition:

> Edit this Sage frame master with ONE targeted correction: make the opening larger so that ALL FOUR rails have the SAME narrow thickness, approximately 8% of the square canvas, NEVER above 9%. In this 1254 x 1254 reference, each rail including every outer and inner fillet should be only 100 pixels thick. Put the four perfectly straight aperture boundaries at x=100, x=1154, y=100 and y=1154. The BOTTOM rail MUST be the same thin 100 pixel width as the top, not the currently deeper bottom. Redraw and recompose the profiles and corner sprigs at natural proportions; do NOT stretch or squash them. Keep the newly designed delicate olive-sprig corner reliefs and soft broad rounded moulding, the matte desaturated burnished antique-gold material, the precise frontal orthographic projection and the flush outside edges. No pearls, no acanthus, no extra ornament on any long rail. All decorative sprigs must remain within the rail areas at the four corners. Central opening absolutely rectangular, uniformly neutral grey, no inner shadow extending into it. Four independent, correctly proportioned corners and four straight quiet rails suitable for repeatable crops. One finished master only, highest native square resolution available, ideally 2048 x 2048; keep the SAME 8% geometry at any resolution. No scene, exterior margins, external shadow, labels, text, glass, painting or props.

Final aesthetic approval belongs to the user in the local browser; generated photographic realism does not imply that this is a photograph of an historical physical frame.
