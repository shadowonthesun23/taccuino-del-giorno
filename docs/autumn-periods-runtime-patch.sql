-- Day Atlas: PATCH FINALE, 89/89 opere (23/31/35), checker completo superato.
-- Progetto verificato: qpfgsfnfyyegeplkdacr (Taccuino del giorno).
-- NON applicare prima della pubblicazione del codice e dei 60 asset di questo branch.
-- Preserva artworks, gli altri periodi e le proprietà aggiuntive dei periodi esistenti.
-- Rileggere questo file se cambiano i cataloghi; nessuna riga resta bloccata.
BEGIN;
DO $patch$
DECLARE
  current_config jsonb;
  desired_periods jsonb := $periods$[{"id":"early-autumn","start":"09-23","end":"10-15","artworkIds":["halle-vendanges-automne","goya-vendimia-otono","arcimboldo-lautomne-autumn","poussin-automne","valckenborch-autumn-september","courbet-forest-in-autumn","monet-autumn-argenteuil","levitan-golden-autumn","sisley-autumn-banks-of-the-seine-near-bougival","cole-catskill-early-autumn","renoir-autumn-landscape","church-autumn","pissarro-big-walnut-autumn-morning-eragny","homer-autumn-tree-tops","millet-haystacks-autumn","chase-gathering-autumn-flowers","boucher-autumn","inness-early-autumn-montclair","lacombe-autumn-the-chestnut-gatherers","ranson-vignes-la-vigne","robbins-autumn-leaves","polenov-golden-autumn","bastien-lepage-october"]},{"id":"full-autumn","start":"10-16","end":"11-15","artworkIds":["millais-autumn-leaves","courbet-la-mer-en-automne-autumn-sea","grimshaw-october-gold","millais-chill-october","klimt-beech-grove","bruegel-return-herd","grimshaw-autumn-glory-the-old-mill","cropsey-hudson-autumn","inness-october","monet-autumn-on-seine-argenteuil","levitan-sokolniki","gauguin-autumn-at-pont-aven-the-aven-running-through-pont-aven","shishkin-autumn","monet-stacks-of-wheat-end-of-day-autumn","van-gogh-four-trees","inness-sunny-autumn-day","inness-near-village-october","pissarro-automne-peupliers-eragny-autumn-poplars-eragny","cropsey-sugar-loaf","hodler-herbstabend-autumn-evening","van-gogh-red-vineyard","sisley-bank-seine-autumn-1876","cole-crawford-notch","slavicek-brizova-nalada-birch-mood-birch-forest","gifford-october-catskills","klimt-tannenwald-i-fir-wood-i","richards-october","brendekilde-wooded-path-in-autumn","osslund-hosten-autumn","kandinsky-herbst-in-bayern-autumn-in-bavaria","cassatt-autumn-portrait-lydia"]},{"id":"late-autumn","start":"11-16","end":"12-20","artworkIds":["harrison-november","grimshaw-autumn-regrets","gogh-avenue-of-poplars-in-autumn","gogh-the-mulberry-tree","munch-autumn-landscape","east-autumn-in-the-valley-of-the-ouse-sussex","philipsen-late-autumn-day-in-the-jgersborg-deer-park-north-of-copenhagen","harris-croham-hurst-surrey-the-last-blush-of-autumn","caillebotte-small-arm-seine-autumn","tommasi-la-caduta-delle-foglie","short-new-forest-in-autumn","munch-autumn-colours","murphy-autumn","raffaelli-street-in-asnieres","ruszczyc-pustka-stare-gniazdo-wind-in-autumn-emptiness","metcalf-autumn-glory","shishkin-autumn-krestovsky-island","munch-autumn-ploughing","shishkin-rowan-trees-autumn","kuindzhi-autumn-mud","daubigny-autumnal-floodplain-landscape","sargent-autumn-leaves","renoir-versailles","friedrich-forest-late-autumn","moras-herbstwald-autumn-forest","munch-the-arbour-in-late-autumn","sisley-white-hoarfrost-saint-martins-summer","corot-italian-landscape-near-marino-in-autumn","monet-grainstacks-white-frost-effect","gogh-avenue-of-poplars-at-sunset","gogh-ravine","pissarro-the-cabbage-field-pontoise","cezanne-autumn-landscape-barnes","monet-the-bodmer-oak-fontainebleau-forest","gauguin-les-alyscamps"]}]$periods$::jsonb;
  merged_periods jsonb;
  next_config jsonb;
BEGIN
  SELECT seasonal_artwork_config INTO current_config
  FROM public.site_settings WHERE id = 'global' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'site_settings/global assente'; END IF;
  current_config := COALESCE(current_config, '{}'::jsonb);
  IF jsonb_typeof(current_config) <> 'object' OR
     (current_config ? 'periods' AND jsonb_typeof(current_config->'periods') <> 'object') OR
     (current_config->'periods' ? 'autumn' AND jsonb_typeof(current_config#>'{periods,autumn}') <> 'array') THEN
    RAISE EXCEPTION 'Configurazione inattesa: nessuna modifica applicata';
  END IF;
  SELECT jsonb_agg(COALESCE(old_period.value, '{}'::jsonb) || desired.value ORDER BY desired.ordinality)
  INTO merged_periods
  FROM jsonb_array_elements(desired_periods) WITH ORDINALITY AS desired(value, ordinality)
  LEFT JOIN LATERAL (
    SELECT value FROM jsonb_array_elements(COALESCE(current_config#>'{periods,autumn}', '[]'::jsonb))
    WHERE value->>'id' = desired.value->>'id' LIMIT 1
  ) old_period ON true;
  next_config := jsonb_set(current_config, '{periods}',
    COALESCE(current_config->'periods', '{}'::jsonb) || jsonb_build_object('autumn', merged_periods), true);
  IF next_config->'artworks' IS DISTINCT FROM current_config->'artworks' THEN
    RAISE EXCEPTION 'Override artworks alterati';
  END IF;
  UPDATE public.site_settings SET seasonal_artwork_config = next_config
  WHERE id = 'global' AND seasonal_artwork_config IS DISTINCT FROM next_config;
END
$patch$;
SELECT id, seasonal_artwork_config->'periods'->'autumn' AS autumn_periods
FROM public.site_settings WHERE id = 'global';
COMMIT;
