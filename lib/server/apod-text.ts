import { load } from 'cheerio';

/** Converts NASA/WordPress fragments and entities into readable editorial text. */
export function stripHtmlToPlainText(value: unknown): string {
  if (typeof value !== 'string') return '';
  let text = value;
  for (let pass = 0; pass < 3; pass += 1) {
    const $ = load(text, {}, false);
    $('script, style, template').remove();
    $('br').replaceWith(' ');
    $('p, div, li, section, h1, h2, h3, h4, h5, h6').append(' ');
    const plain = $.root().text();
    if (plain === text) break;
    text = plain;
  }
  return text.replace(/[\s\u00a0]+/gu, ' ').trim();
}
