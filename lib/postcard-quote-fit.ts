export const POSTCARD_QUOTE_SAFETY_GAP = 16;
/** Allow up to three lines beyond the portrait before moving the quote below it. */
export const POSTCARD_QUOTE_WRAP_OVERFLOW_LINES = 3;

const fitProperties = [
  '--postcard-quote-size', '--postcard-quote-line-height', '--postcard-quote-tracking',
  '--postcard-quote-source-gap', '--postcard-quote-caption-gap',
] as const;

function bottomWithinSection(element: HTMLElement, section: HTMLElement): number {
  let top = 0;
  let current: HTMLElement | null = element;
  while (current && current !== section) {
    top += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  // Layout offsets stay stable while the postcard is flipped, tilted or entering.
  return top + element.offsetHeight;
}

/** Determine natural portrait flow first, then fit complete copy into the fixed paper area. */
export function fitPostcardQuote(section: HTMLElement): { wrapped: boolean; fits: boolean } | null {
  const view = section.ownerDocument.defaultView;
  const copy = section.querySelector<HTMLElement>('.daily-postcard-quote-copy');
  const portrait = section.querySelector<HTMLElement>('.daily-postcard-quote-author-frame');
  const quote = copy?.querySelector<HTMLElement>('blockquote');
  const source = copy?.querySelector<HTMLElement>('.daily-postcard-quote-source');
  const caption = copy?.querySelector<HTMLElement>('figcaption');
  if (!view || !copy || !portrait || !quote || !caption || !section.clientWidth || !section.clientHeight) return null;

  fitProperties.forEach(property => section.style.removeProperty(property));
  section.classList.remove('is-wrap');
  const quoteStyle = view.getComputedStyle(quote);
  const fontSize = Number.parseFloat(quoteStyle.fontSize);
  const lineHeightPx = Number.parseFloat(quoteStyle.lineHeight);
  if (!Number.isFinite(fontSize) || !Number.isFinite(lineHeightPx) || fontSize <= 0) return null;
  // Only the quotation can justify flowing text beneath the portrait. The source,
  // author and dates still participate in fitting, but must not trigger wrapping.
  const wrapped = bottomWithinSection(quote, section)
    > bottomWithinSection(portrait, section) + lineHeightPx * POSTCARD_QUOTE_WRAP_OVERFLOW_LINES;
  section.classList.toggle('is-wrap', wrapped);

  const paddingBottom = Number.parseFloat(view.getComputedStyle(section).paddingBottom) || 0;
  const limit = section.clientHeight - paddingBottom - POSTCARD_QUOTE_SAFETY_GAP;
  const fits = () => Math.max(...[quote, source, caption].filter((element): element is HTMLElement => Boolean(element))
    .map(element => bottomWithinSection(element, section))) <= limit;
  if (fits()) return { wrapped, fits: true };

  // Eight size candidates at most; never enlarge a smaller responsive preset.
  const minimumSize = Math.min(fontSize, 11.5);
  for (const scale of [0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.6, 0]) {
    const size = Math.max(minimumSize, fontSize * scale);
    section.style.setProperty('--postcard-quote-size', `${size}px`);
    if (fits()) return { wrapped, fits: true };
    if (size === minimumSize) break;
  }

  const lineHeight = lineHeightPx / fontSize;
  // The long preset is already tightly led; do not compress it any further.
  const minimumLineHeight = Math.min(lineHeight, 1.02);
  for (const reduction of [0.02, 0.04, 0.06, 0.08]) {
    const leading = Math.max(minimumLineHeight, lineHeight - reduction);
    section.style.setProperty('--postcard-quote-line-height', String(leading));
    if (fits()) return { wrapped, fits: true };
    if (leading === minimumLineHeight) break;
  }

  for (const tracking of [-0.005, -0.01, -0.015]) {
    section.style.setProperty('--postcard-quote-tracking', `${tracking}em`);
    if (fits()) return { wrapped, fits: true };
  }

  const sourceGap = source ? Number.parseFloat(view.getComputedStyle(source).marginTop) || 0 : 0;
  const captionGap = Number.parseFloat(view.getComputedStyle(caption).marginTop) || 0;
  for (const reduction of [1, 2]) {
    section.style.setProperty('--postcard-quote-source-gap', `${Math.max(2, sourceGap - reduction)}px`);
    section.style.setProperty('--postcard-quote-caption-gap', `${Math.max(2, captionGap - reduction)}px`);
    if (fits()) return { wrapped, fits: true };
  }
  return { wrapped, fits: false };
}
