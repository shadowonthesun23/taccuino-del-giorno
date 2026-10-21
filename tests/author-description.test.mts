import assert from 'node:assert/strict';
import test from 'node:test';

const authorDescriptionModule = '../lib/author-description.ts';
const { getAuthorQualification, getAuthorShortDescription, getAuthorTeaser, sanitizeAuthorDescription } = await import(authorDescriptionModule);

test('removes legacy editorial-selection prefixes only at the start', () => {
  const prefix = ['Scelta', 'editoriale'].join(' ');

  assert.equal(sanitizeAuthorDescription(`${prefix}: scrittore e giornalista.`), 'scrittore e giornalista.');
  assert.equal(sanitizeAuthorDescription(`${prefix.toUpperCase()} — scrittore e giornalista.`), 'scrittore e giornalista.');
  assert.equal(sanitizeAuthorDescription(`${prefix} - scrittore e giornalista.`), 'scrittore e giornalista.');
  assert.equal(
    sanitizeAuthorDescription(`Una frase normale che cita ${prefix}: senza usarlo come prefisso.`),
    `Una frase normale che cita ${prefix}: senza usarlo come prefisso.`,
  );
});

test('gives the live author teaser more room without fabricating a full stop', () => {
  const longDescription = `${'Una descrizione biografica abbastanza ampia per verificare il limite della tavola '.repeat(5).trim()}. Seconda frase.`;
  const teaser = getAuthorTeaser(longDescription, 210);

  assert.ok(teaser.length <= 211);
  assert.ok(teaser.endsWith('…'));
  assert.ok(!teaser.endsWith('.'));
});

test('the full Tavola biography preserves initials and excludes the second sentence', () => {
  for (const author of ['Ursula K. Le Guin', 'J. R. R. Tolkien', 'C. S. Lewis', 'W. B. Yeats', 'Italo Calvino']) {
    const first = `Nata oggi nel 1929 a Berkeley, in California, ${author} ha scritto romanzi e racconti che esplorano mondi immaginari e interrogano la società.`;
    assert.ok(first.length > 112);
    assert.equal(getAuthorTeaser(`${first} Una seconda frase da escludere.`, Number.MAX_SAFE_INTEGER), first);
    assert.equal(getAuthorTeaser(first, Number.MAX_SAFE_INTEGER), first);
  }
});

test('keeps a brief opening qualification and its saved punctuation', () => {
  const description = 'Scrittore e giornalista cileno. Una biografia molto più articolata segue qui.';
  assert.equal(getAuthorShortDescription(description, 'Nome Cognome'), 'Scrittore e giornalista cileno.');
  assert.equal(getAuthorQualification(description, 'Nome Cognome'), 'Scrittore e giornalista cileno');
  assert.equal(getAuthorShortDescription('Poetessa e scrittrice italiana'), 'Poetessa e scrittrice italiana.');
  assert.equal(getAuthorShortDescription('Scrittore e giornalista cileno. Nome Cognome fu una figura celebre.', 'Nome Cognome'),
    'Scrittore e giornalista cileno.');
});

for (const [copula, qualification, expected] of [
  ['fu', 'un poeta e narratore italiano', 'Poeta e narratore italiano.'],
  ['è stato', 'uno scrittore e giornalista cileno', 'Scrittore e giornalista cileno.'],
  ['è stata', 'una poetessa e scrittrice italiana', 'Poetessa e scrittrice italiana.'],
] as const) test(`extracts the qualification after name + ${copula}`, () => {
  const description = `Nome Cognome ${copula} ${qualification}. Altri dettagli biografici.`;
  assert.equal(getAuthorShortDescription(description, 'Nome Cognome'), expected);
  assert.equal(getAuthorQualification(description, 'Nome Cognome'), qualification);
});

test('Jennifer Egan retains her complete saved qualification after the present copula', () => {
  const biography = 'Nata in questo giorno nel 1962, Jennifer Egan è una scrittrice statunitense nota per la sua prosa incisiva e la sperimentazione formale.';
  assert.equal(getAuthorShortDescription(biography, 'Jennifer Egan'),
    'Scrittrice statunitense nota per la sua prosa incisiva e la sperimentazione formale.');
  assert.equal(getAuthorQualification(biography, 'Jennifer Egan'),
    'una scrittrice statunitense nota per la sua prosa incisiva e la sperimentazione formale');
});

for (const [qualification, expected] of [
  ['uno scrittore italiano noto per i suoi racconti', 'Scrittore italiano noto per i suoi racconti.'],
  ['un poeta francese', 'Poeta francese.'],
  ['una filosofa francese', 'Filosofa francese.'],
  ['una poetessa italiana', 'Poetessa italiana.'],
  ['un filosofo francese', 'Filosofo francese.'],
] as const) test(`extracts present identification: è ${qualification}`, () => {
  const preamble = `${qualification.startsWith('una ') ? 'Nata' : 'Nato'} in questo giorno nel 1900, `;
  for (const opening of ['Nome Cognome ', `${preamble}Nome Cognome `, preamble]) {
    const biography = `${opening}è ${qualification}. Altri dettagli.`;
    assert.equal(getAuthorShortDescription(biography, 'Nome Cognome'), expected);
    assert.equal(getAuthorQualification(biography, 'Nome Cognome'), qualification);
  }
});

test('preserves complete brief modifiers for past and present identifications', () => {
  for (const copula of ['è', 'è stato', 'fu']) {
    assert.equal(getAuthorShortDescription(`Nome Cognome ${copula} uno scrittore italiano noto per i suoi racconti.`, 'Nome Cognome'),
      'Scrittore italiano noto per i suoi racconti.');
  }
  assert.equal(getAuthorShortDescription('Nome Cognome è stata una scrittrice italiana nota per i suoi racconti.', 'Nome Cognome'),
    'Scrittrice italiana nota per i suoi racconti.');
});

test('a long present identification reduces to an autonomous saved qualification', () => {
  const biography = `Nome Cognome è una scrittrice statunitense nota per ${'la sua prosa incisiva e la sperimentazione formale '.repeat(5)}.`;
  assert.equal(getAuthorShortDescription(biography, 'Nome Cognome'), 'Scrittrice statunitense.');
});

test('removes the complete anniversary preamble before an explicit identification', () => {
  assert.equal(getAuthorShortDescription(
    'Nato a Roma, nel Lazio, in questo giorno nel 1900, Nome Cognome fu un poeta e narratore italiano. Altri dettagli.',
    'Nome Cognome',
  ), 'Poeta e narratore italiano.');
  assert.equal(getAuthorShortDescription(
    'Scomparsa in questa data nel 1936, è stata una scrittrice italiana. Altri dettagli.',
  ), 'Scrittrice italiana.');
});

test('uses a short complete first sentence without inventing an identification', () => {
  const description = 'Una biografia non riconoscibile racconta un percorso personale. È stata una grande scrittrice.';
  assert.equal(getAuthorQualification(description, 'Nome Cognome'), '');
  assert.equal(getAuthorShortDescription(description, 'Nome Cognome'), 'Una biografia non riconoscibile racconta un percorso personale.');
});

test('chooses an autonomous qualification from a long description and keeps Social conservative', () => {
  const qualification = `uno scrittore e giornalista italiano ${'attento alla storia culturale e alle trasformazioni sociali '.repeat(5)}`.trim();
  const description = `Nome Cognome fu ${qualification}. Altri dettagli.`;
  const result = getAuthorShortDescription(description, 'Nome Cognome', 120);
  assert.equal(result, 'Scrittore e giornalista italiano.');
  assert.equal(getAuthorQualification(description, 'Nome Cognome'), '');
});

test('the Finnish writer loses the long dependent award clause without a truncated phrase', () => {
  for (const ending of ['...', '…', '.']) {
    const biography = `Uno scrittore finlandese, insignito del Premio Nobel per la letteratura nel 1939 per la sua produzione narrativa${ending}`;
    assert.equal(getAuthorShortDescription(biography), 'Scrittore finlandese.');
    assert.equal(getAuthorShortDescription(`Nome Cognome fu ${biography}`, 'Nome Cognome'), 'Scrittore finlandese.');
  }
});

test('keeps a complete role list before a long apposition', () => {
  assert.equal(getAuthorShortDescription('Filosofo e scrittore francese, tra i maggiori esponenti di una corrente intellettuale e culturale…'),
    'Filosofo e scrittore francese.');
  assert.equal(getAuthorShortDescription('Poeta, narratore e giornalista italiano, insignito di numerosi premi per la sua…'),
    'Poeta, narratore e giornalista italiano.');
});

test('does not turn a saved ellipsis into a supposedly complete qualification', () => {
  assert.equal(getAuthorShortDescription('Uno scrittore finlandese molto interessato alla…'), 'Scrittore.');
  assert.equal(getAuthorShortDescription('Una vicenda personale iniziata con…'), '');
});

for (const word of ['per', 'di', 'che', 'con', 'nel', 'della', 'e', 'sua']) test(`never closes a suspended qualification ending in ${word}`, () => {
  for (const ending of ['.', '…', '...']) {
    const result = getAuthorShortDescription(`Uno scrittore finlandese ${word}${ending}`);
    assert.ok(result.endsWith('.'));
    assert.doesNotMatch(result, new RegExp(`\\b${word}[.!?]*$`, 'iu'));
    assert.doesNotMatch(result, /…|\.{2}/u);
  }
});

test('prefers a complete essential profession even when it exceeds the requested measure', () => {
  assert.equal(getAuthorShortDescription('Uno scrittore finlandese, insignito di numerosi premi…', '', 3), 'Scrittore.');
});

test('unrecognized long prose is omitted rather than converted into a clipped teaser', () => {
  const description = `${'Un percorso personale ampio e documentato attraverso molti luoghi e incontri '.repeat(8)}.`;
  assert.equal(getAuthorShortDescription(description), '');
});

test('removes legacy editorial prefixes for both shared description paths', () => {
  const description = 'Scelta editoriale: Scrittore e giornalista cileno. Altri dettagli.';
  assert.equal(getAuthorShortDescription(description), 'Scrittore e giornalista cileno.');
  assert.equal(getAuthorQualification(description), 'Scrittore e giornalista cileno');
});
