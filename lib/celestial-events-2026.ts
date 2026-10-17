import type { LanguageCode } from './types';
import type { SkyRegion } from './visible-planets';

export type CelestialEventType = 'meteor-shower' | 'conjunction' | 'lunar-eclipse' | 'opposition' | 'occultation';
export type EventVisibility = 'observable' | 'conditional' | 'not-visible' | 'unverified';
type LocalizedText = Record<LanguageCode, string>;

export interface CelestialEvent {
  id: string;
  type: CelestialEventType;
  assetType: CelestialEventType;
  title: LocalizedText;
  /** Original editorial copy, separate from the verified facts below. */
  description: LocalizedText;
  /** Europe/Rome calendar dates, inclusive; a night explicitly spans two dates. */
  startDate: string;
  endDate: string;
  period: 'day' | 'night';
  peakUtc?: string;
  peakEndUtc?: string;
  approximate?: boolean;
  sourceUrl: string;
  sourceMirrorUrl?: string;
  verification: string;
  visibility: Readonly<Record<SkyRegion, EventVisibility>>;
  visibilityEvidence: string;
  priority: number;
}

const text = (IT: string, EN: string, FR: string, DE: string, ES: string, PT: string): LocalizedText => ({ IT, EN, FR, DE, ES, PT });
const everywhere = (status: EventVisibility): Readonly<Record<SkyRegion, EventVisibility>> => ({ north: status, center: status, south: status });
const imo = 'https://imo.net/files/meteor-shower/cal2026.pdf';
const imoMirror = 'https://www.researchgate.net/publication/393092133_2026_IMO_Meteor_Shower_Calendar';
const nasa = 'https://eclipse.gsfc.nasa.gov/OH/OH2026.html';
const engine = 'https://github.com/cosinekitty/astronomy/tree/master/source/js#SearchRelativeLongitude';

const darkSky = text('Cielo buio, sguardo ampio.', 'Dark skies, a wide view.', 'Ciel sombre, regard large.', 'Dunkler Himmel, weiter Blick.', 'Cielo oscuro, mirada amplia.', 'Céu escuro, olhar amplo.');
const moonlight = text('La luce lunare attenua le meteore.', 'Moonlight dims the meteors.', 'La Lune atténue les météores.', 'Mondlicht schwächt die Meteore.', 'La Luna atenúa los meteoros.', 'O luar atenua os meteoros.');
const afterMidnight = text('Meteore da cercare dopo mezzanotte.', 'Look for meteors after midnight.', 'Chercher les météores après minuit.', 'Meteore nach Mitternacht suchen.', 'Buscar meteoros tras medianoche.', 'Procurar meteoros após a meia-noite.');

function meteor(id: string, title: LocalizedText, startDate: string, endDate: string, description: LocalizedText, verification: string, peakUtc?: string, peakEndUtc?: string): CelestialEvent {
  return {
    id: `2026-${id}`, type: 'meteor-shower', assetType: 'meteor-shower', title, description,
    startDate, endDate, period: startDate === endDate ? 'day' : 'night', peakUtc, peakEndUtc, approximate: true,
    sourceUrl: imo, sourceMirrorUrl: imoMirror, verification, priority: 50,
    visibility: everywhere('conditional'),
    visibilityEvidence: 'IMO 2026, named shower section and Table 5: these radiants rise at 38–46° N. Observable activity requires darkness and sufficient radiant altitude; moonlight, weather, obstructions and light pollution can limit it. No local rate or exact observing time is promised.',
  };
}

function opposition(body: string, title: LocalizedText, instant: string, telescope = false): CelestialEvent {
  const date = instant.slice(0, 10); // All four stored instants retain this date in Europe/Rome.
  return {
    id: `2026-${body}-opposition`, type: 'opposition', assetType: 'opposition', title,
    description: telescope
      ? text('Da cercare con un telescopio.', 'A telescope is needed.', 'Un télescope est nécessaire.', 'Ein Teleskop ist nötig.', 'Se necesita telescopio.', 'É necessário telescópio.')
      : text('Una buona stagione per osservarlo.', 'A good season to observe it.', 'Une belle saison pour l’observer.', 'Eine gute Zeit zur Beobachtung.', 'Buena época para observarlo.', 'Boa época para o observar.'),
    startDate: date, endDate: date, period: 'day', peakUtc: instant,
    sourceUrl: engine, verification: `astronomy-engine 2.1.19: SearchRelativeLongitude(Body.${body}, 0, 2026-01-01T00:00:00Z). Event instant, not an observing-time recommendation.`,
    visibility: everywhere(telescope ? 'conditional' : 'observable'), priority: 60,
    visibilityEvidence: 'Geometry checked with astronomy-engine Equator/Horizon at the three existing reference cities during the event night. Planet above the horizon in darkness. Uranus and Neptune require optical equipment. Weather and local obstructions are not included.',
  };
}

/** Curated selection, not a complete ephemeris. Sources checked 2026-10-17.
 * No annual recurrence is inferred. Occultations await verified local tracks.
 * Exact times are UTC instants; the presentation always converts to Europe/Rome.
 */
export const CELESTIAL_EVENTS_2026: readonly CelestialEvent[] = [
  meteor('quadrantids', text('Quadrantidi', 'Quadrantids', 'Quadrantides', 'Quadrantiden', 'Cuadrántidas', 'Quadrântidas'), '2026-01-03', '2026-01-04', moonlight, 'IMO pp. 3–4: Jan 3 around 21 UT, Full Moon.', '2026-01-03T21:00:00Z'),
  opposition('Jupiter', text('Giove all’opposizione', 'Jupiter at opposition', 'Jupiter en opposition', 'Jupiter in Opposition', 'Júpiter en oposición', 'Júpiter em oposição'), '2026-01-10T08:29:31.660Z'),
  {
    id: '2026-march-lunar-eclipse', type: 'lunar-eclipse', assetType: 'lunar-eclipse',
    title: text('Eclissi totale di Luna', 'Total lunar eclipse', 'Éclipse totale de Lune', 'Totale Mondfinsternis', 'Eclipse total de Luna', 'Eclipse lunar total'),
    description: text('La Luna è sotto il nostro orizzonte.', 'The Moon is below our horizon.', 'La Lune est sous notre horizon.', 'Der Mond steht unter dem Horizont.', 'La Luna está bajo el horizonte.', 'A Lua está abaixo do horizonte.'),
    startDate: '2026-03-03', endDate: '2026-03-03', period: 'day', peakUtc: '2026-03-03T11:34:00Z', sourceUrl: nasa,
    verification: 'NASA OH2026: total lunar eclipse, maximum 11:34 UT; penumbra 08:44–14:23 UT.', priority: 100,
    visibility: everywhere('not-visible'),
    visibilityEvidence: 'astronomy-engine Equator/Horizon sampled throughout the NASA penumbral interval: Moon below horizon for Milano, Roma and Palermo.',
  },
  meteor('lyrids', text('Liridi', 'Lyrids', 'Lyrides', 'Lyriden', 'Líridas', 'Líridas'), '2026-04-22', '2026-04-23', darkSky, 'IMO p. 7: nominal Apr 22 19:40 UT; variable between Apr 22 16:40 and Apr 23 00:00 UT. Nominal peak is not a guaranteed observing time.', '2026-04-22T19:40:00Z'),
  meteor('eta-aquariids', text('Eta Aquaridi', 'Eta Aquariids', 'Êta Aquarides', 'Eta-Aquariiden', 'Eta Acuáridas', 'Eta Aquáridas'), '2026-05-06', '2026-05-06', moonlight, 'IMO Table 5: May 6; no exact hour adopted. Low morning radiant at northern latitudes, waning gibbous Moon.'),
  {
    id: '2026-venus-jupiter', type: 'conjunction', assetType: 'conjunction',
    title: text('Venere e Giove', 'Venus and Jupiter', 'Vénus et Jupiter', 'Venus und Jupiter', 'Venus y Júpiter', 'Vénus e Júpiter'),
    description: text('Vicini nel cielo dopo il tramonto.', 'Close in the sky after sunset.', 'Proches dans le ciel au crépuscule.', 'Am Abendhimmel nah beieinander.', 'Cercanos al caer la tarde.', 'Próximos no céu após o ocaso.'),
    startDate: '2026-06-09', endDate: '2026-06-09', period: 'day',
    sourceUrl: 'https://www.jpl.nasa.gov/videos/whats-up-june-2026/',
    verification: 'NASA/JPL June 2026 skywatching; NASA APOD 2026-06-12 confirms close conjunction June 9, less than 2 degrees. No exact hour adopted.', priority: 80,
    visibility: everywhere('unverified'), visibilityEvidence: 'Date and apparent approach verified by NASA; no city-specific observing window has been verified for this catalog. Do not infer local visibility from a global conjunction.',
  },
  meteor('perseids', text('Perseidi', 'Perseids', 'Perséides', 'Perseiden', 'Perseidas', 'Perseidas'), '2026-08-12', '2026-08-13', darkSky, 'IMO p. 11: traditional maximum Aug 13 02–04 UT; broad peak can vary, moon-free nights.', '2026-08-13T02:00:00Z', '2026-08-13T04:00:00Z'),
  {
    id: '2026-august-lunar-eclipse', type: 'lunar-eclipse', assetType: 'lunar-eclipse',
    title: text('Eclissi parziale di Luna', 'Partial lunar eclipse', 'Éclipse partielle de Lune', 'Partielle Mondfinsternis', 'Eclipse parcial de Luna', 'Eclipse lunar parcial'),
    description: text('La Luna scende verso ovest.', 'The Moon sinks in the west.', 'La Lune descend vers l’ouest.', 'Der Mond sinkt im Westen.', 'La Luna desciende al oeste.', 'A Lua desce a oeste.'),
    startDate: '2026-08-28', endDate: '2026-08-28', period: 'day', peakUtc: '2026-08-28T04:13:00Z', sourceUrl: nasa,
    verification: 'NASA OH2026: partial lunar eclipse, maximum 04:13 UT; partial phase 02:34–05:52 UT.', priority: 100,
    visibility: everywhere('conditional'),
    visibilityEvidence: 'At maximum Moon altitude is about 4.7° Milano, 3.5° Roma, 3.9° Palermo (astronomy-engine, standard refraction); partial phase starts above horizon but ends below it in all three cities. Low clear western horizon required; not the full eclipse.',
  },
  opposition('Neptune', text('Nettuno all’opposizione', 'Neptune at opposition', 'Neptune en opposition', 'Neptun in Opposition', 'Neptuno en oposición', 'Neptuno em oposição'), '2026-09-26T01:26:55.635Z', true),
  opposition('Saturn', text('Saturno all’opposizione', 'Saturn at opposition', 'Saturne en opposition', 'Saturn in Opposition', 'Saturno en oposición', 'Saturno em oposição'), '2026-10-04T12:12:54.016Z'),
  meteor('draconids', text('Draconidi', 'Draconids', 'Draconides', 'Draconiden', 'Dracónidas', 'Dracónidas'), '2026-10-08', '2026-10-09', text('Meteore lente, nessuna tempesta prevista.', 'Slow meteors; no storm predicted.', 'Météores lents, sans tempête prévue.', 'Langsame Meteore, kein Sturm erwartet.', 'Meteoros lentos, sin tormenta prevista.', 'Meteoros lentos, sem tempestade prevista.'), 'IMO pp. 15–16: Oct 9 01 UT, no enhanced rates predicted.', '2026-10-09T01:00:00Z'),
  meteor('orionids', text('Orionidi', 'Orionids', 'Orionides', 'Orioniden', 'Oriónidas', 'Oriónidas'), '2026-10-21', '2026-10-21', afterMidnight, 'IMO pp. 16–17: Oct 21, no exact maximum hour adopted. Radiant useful from around local midnight. Date-only peak: do not assign an arbitrary single observing night.'),
  meteor('leonids', text('Leonidi', 'Leonids', 'Léonides', 'Leoniden', 'Leónidas', 'Leónidas'), '2026-11-17', '2026-11-18', afterMidnight, 'IMO p. 18: nominal nodal peak Nov 17 23:45 UT = Nov 18 00:45 CET; model alternatives exist. Night Nov 17–18, not Nov 16–17.', '2026-11-17T23:45:00Z'),
  opposition('Uranus', text('Urano all’opposizione', 'Uranus at opposition', 'Uranus en opposition', 'Uranus in Opposition', 'Urano en oposición', 'Urano em oposição'), '2026-11-25T22:27:02.536Z', true),
  meteor('geminids', text('Geminidi', 'Geminids', 'Géminides', 'Geminiden', 'Gemínidas', 'Gemínidas'), '2026-12-14', '2026-12-14', text('Meteore luminose, massimo ampio.', 'Bright meteors, a broad maximum.', 'Météores brillants, maximum étalé.', 'Helle Meteore, breites Maximum.', 'Meteoros brillantes, máximo amplio.', 'Meteoros brilhantes, máximo amplo.'), 'IMO pp. 20–21: Dec 14 14 UT, broad maximum, variable Dec 13 21 UT to Dec 14 18 UT. Daytime nominal maximum is not an invitation to observe at 15:00 CET.', '2026-12-14T14:00:00Z'),
  meteor('ursids', text('Ursidi', 'Ursids', 'Ursides', 'Ursiden', 'Úrsidas', 'Úrsidas'), '2026-12-22', '2026-12-23', moonlight, 'IMO p. 14: Dec 22 22 UT; bright Moon.', '2026-12-22T22:00:00Z'),
];
