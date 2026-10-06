// A secondary guard catches untranslated passages. The prompt also declares
// the original language; this does not replace verification of attribution.
const LANGUAGE_WORDS = {
  it: 'il lo la gli le un una uno e di da del della delle degli che con per non è questo questa sono essere nella nelle nel anche ogni sempre niente quando perché perche più cioè noi io mio sua suo citazione testo autentico',
  en: 'the and is are was were you your its have has with this that which what not never always nothing every when would should could',
  fr: 'je nous vous suis est sont avec dans une des du aux ne pas mais jamais toujours rien chaque quand pourquoi cette ceci',
  de: 'ich wir sie ist sind nicht ein eine einer eines und mit das dem den der die aber immer nichts wenn warum',
  es: 'el soy somos estoy está estan están los las una unos unas pero nunca siempre nada cuando porque nuestro nuestra que',
  pt: 'sou somos estou está estão os uma umas mas nunca sempre nada quando porque nosso nossa não nao',
} as const;

export function hasClearlyForeignQuoteText(text: string): boolean {
  const words = text.toLocaleLowerCase('it-IT').match(/\p{L}+/gu) ?? [];
  const scores = Object.entries(LANGUAGE_WORDS).map(([language, markers]) => {
    const vocabulary = new Set(markers.split(' '));
    return { language, score: words.filter(word => vocabulary.has(word)).length };
  });
  const italian = scores[0].score;
  return scores.some(({ language, score }) => language !== 'it' && score >= 2 && score > italian);
}

/** Only the verified original or its explicitly marked Italian translation may leave the server. */
export function resolveItalianEditorialQuote(original: string, originalLanguage = 'it', translation = '') {
  if (!/^[a-z]{2,3}$/u.test(originalLanguage)) throw new Error('Lingua originale della citazione non valida.');
  if (originalLanguage === 'it') {
    if (hasClearlyForeignQuoteText(original)) throw new Error('La citazione non risulta in italiano: occorre una traduzione editoriale fedele.');
    if (translation.trim()) throw new Error('Una citazione italiana verificata non deve essere riscritta.');
    return { text: original, translated: false };
  }
  if (!translation.trim() || translation.trim() === original.trim() || hasClearlyForeignQuoteText(translation)) {
    throw new Error('La traduzione italiana della citazione è assente o non valida.');
  }
  return { text: translation.trim(), translated: true };
}
