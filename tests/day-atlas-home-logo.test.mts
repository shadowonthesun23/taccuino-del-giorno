import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { getHomeDayEntry, getHomeDayNavigationUrl } from '../lib/public-urls.ts';
import { isDuplicatePendingDayRequest, shouldInterceptDayAtlasLogoClick } from '../lib/day-navigation.ts';
import { getRomeDateIso } from '../lib/date-utils.ts';

const home = readFileSync(new URL('../app/components/NotebookHome.tsx', import.meta.url), 'utf8');
const todayRoute = readFileSync(new URL('../app/api/oggi/route.ts', import.meta.url), 'utf8');
const rootPage = readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const today = '2026-10-10';

test('DAY ATLAS logo remains an accessible native anchor and keeps its original SVG and focus styles', () => {
  const brandStart = home.indexOf('<div className="journal-brand-lockup">');
  const headingStart = home.indexOf('<h1', brandStart);
  const brand = home.slice(brandStart, headingStart);

  assert.match(brand, /<a\s+href="\/"/u);
  assert.match(brand, /onClick=\{handleDayAtlasLogoClick\}/u);
  assert.doesNotMatch(brand, /<Link|next\/link|target=/u);
  assert.match(brand, /aria-label=\{\{ IT: 'Vai alla Home del giorno corrente'/u);
  assert.match(brand, /src="\/brand\/day-atlas-lockup-writers-blood\.svg"/u);
  assert.match(styles, /\.journal-brand-lockup a:focus-visible\s*\{[^}]*outline:\s*2px solid/u);
  assert.match(styles, /\.journal-brand-lockup a\s*\{[^}]*cursor:\s*pointer/u);
});

test('ordinary logo click is intercepted while modified and middle clicks keep native anchor behavior', () => {
  assert.equal(shouldInterceptDayAtlasLogoClick({ button: 0 }), true);
  assert.equal(shouldInterceptDayAtlasLogoClick({ button: 0, metaKey: true }), false);
  assert.equal(shouldInterceptDayAtlasLogoClick({ button: 0, ctrlKey: true }), false);
  assert.equal(shouldInterceptDayAtlasLogoClick({ button: 0, shiftKey: true }), false);
  assert.equal(shouldInterceptDayAtlasLogoClick({ button: 0, altKey: true }), false);
  assert.equal(shouldInterceptDayAtlasLogoClick({ button: 1 }), false);

  const handlerStart = home.indexOf('const handleDayAtlasLogoClick');
  const handlerEnd = home.indexOf('\n  };', handlerStart) + '\n  };'.length;
  const handler = home.slice(handlerStart, handlerEnd);
  assert.match(handler, /if \(!shouldInterceptDayAtlasLogoClick\(event\)\) return/u);
  assert.match(handler, /event\.preventDefault\(\)/u);
  assert.match(handler, /caricaGiorno\(null, true\)/u);
});

test('historical day → logo → today uses the current Rome date and updates the day URL', () => {
  const historicalUrl = 'https://dayatlas.example/9-ottobre-2026';
  assert.deepEqual(getHomeDayEntry(historicalUrl), { date: '2026-10-09' });

  const afterLogo = getHomeDayNavigationUrl(historicalUrl, null, undefined, today);
  assert.equal(afterLogo, 'https://dayatlas.example/10-ottobre-2026');
  assert.deepEqual(getHomeDayEntry(afterLogo), { date: today });
  assert.equal(getRomeDateIso(new Date('2026-10-09T22:30:00.000Z')), today);
  assert.match(home, /const todayIso = getRomeDateIso\(\)/u);
  assert.match(todayRoute, /dataIso = getRomeDateIso\(\)/u);
  assert.match(todayRoute, /timeZone: 'Europe\/Rome'/u);
});

test('multiple consecutive historical selections still let the logo return directly to today', () => {
  const firstHistoric = 'https://dayatlas.example/8-ottobre-2026';
  const secondHistoric = getHomeDayNavigationUrl(firstHistoric, '2026-10-09', undefined, today);
  const thirdHistoric = getHomeDayNavigationUrl(secondHistoric, '2026-10-08', undefined, today);
  const afterLogo = getHomeDayNavigationUrl(thirdHistoric, null, undefined, today);

  assert.equal(secondHistoric, 'https://dayatlas.example/9-ottobre-2026');
  assert.equal(thirdHistoric, 'https://dayatlas.example/8-ottobre-2026');
  assert.equal(afterLogo, 'https://dayatlas.example/10-ottobre-2026');
  assert.deepEqual(getHomeDayEntry(afterLogo), { date: today });
});

test('root URL with stale historical React state is refreshed through the in-app today request', () => {
  const rootEntry = getHomeDayEntry('https://dayatlas.example/');
  assert.deepEqual(rootEntry, { date: null });
  assert.match(home, /const handleDayAtlasLogoClick[\s\S]*?caricaGiorno\(null, true\)/u);
  assert.match(home, /fetch\(url, \{ cache: 'no-store' \}\)/u);
  assert.match(home, /setData\(nextData\); setDataOriginale\(nextData\)[\s\S]*?setDataSelezionata\(dataIso\)/u);
  assert.match(home, /getHomeDayNavigationUrl\(window\.location\.href, dataIso, targetSection, resolvedDate\)/u);
  assert.match(home, /if \(!usePageTurn\) \{\s*setIsPreloadExiting\(true\)/u);
  assert.match(home, /if \(usePageTurn\) \{\s*window\.requestAnimationFrame/u);
  assert.match(home, /return scheduleDayArrival\(arrival\.anchor/u);
  assert.match(rootPage, /return <NotebookHomePage\s*\/>/u);
});

test('clicking while already on today still refreshes once and concurrent duplicate requests are suppressed', () => {
  assert.equal(isDuplicatePendingDayRequest(today, today), true);
  assert.equal(isDuplicatePendingDayRequest('2026-10-09', today), false);
  assert.match(home, /if \(activeDayRequest\.current && isDuplicatePendingDayRequest\(activeDayRequest\.current\.date, requestDate\)\) return/u);
  assert.match(home, /activeDayRequest\.current = \{ requestId, date: requestDate \}/u);
  assert.match(home, /activeDayRequest\.current = null/u);
  assert.match(home, /const url = dataIso \? `\/api\/oggi\?data=\$\{dataIso\}` : '\/api\/oggi'/u);
  assert.match(home, /setIsTurningPage\(true\)/u);
  assert.match(home, /requestId !== latestDayRequestId/u);
  assert.match(home, /window\.setTimeout\(\(\) => \{\s*if \(requestId !== latestDayRequestId\) return;\s*if \(activeDayRequest\.current\?\.requestId === requestId\)/u);
});

test('today root remains a root URL while stale date query state is removed', () => {
  const staleRoot = 'https://dayatlas.example/?data=2026-10-09#citazione';
  const navigationUrl = getHomeDayNavigationUrl(staleRoot, null, undefined, today);
  const afterLogoUrl = new URL(navigationUrl);
  afterLogoUrl.hash = '';
  const afterLogo = afterLogoUrl.href;
  assert.equal(afterLogo, 'https://dayatlas.example/');
  assert.deepEqual(getHomeDayEntry(afterLogo), { date: null });
  assert.match(home, /const nextUrl = !dataIso[\s\S]*?url\.hash = ''/u);
});
