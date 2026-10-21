/** Select the first saved sentence without treating name initials as endings. */
export function getFirstSentence(text: string): string {
  // Equal-length placeholders preserve offsets into the untouched original.
  const boundaries = text.replace(/(?<!\p{L})(\p{Lu})\.(?=\s*\p{Lu})/gu, '$1_');
  const first = new Intl.Segmenter('it', { granularity: 'sentence' })
    .segment(boundaries)[Symbol.iterator]().next().value;
  return first ? text.slice(0, first.segment.length).trim() : '';
}
