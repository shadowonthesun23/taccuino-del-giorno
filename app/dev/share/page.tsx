import { notFound } from 'next/navigation';
import { SharePreviewControls } from '@/components/share/SharePreviewControls';
import { SharePreviewPages } from '@/components/share/SharePreviewPages';
import { garamond, janeAust } from '@/lib/fonts';
import { DEV_POEM, isSharePreviewEnabled } from '@/lib/share/dev-fixture';
import { DEV_BIBLE } from '@/lib/share/dev-bible-fixture';
import { DEV_QUOTE_CASES } from '@/lib/share/dev-quote-fixture';
import { DEV_WORD_CASES } from '@/lib/share/dev-word-fixture';
import { getSharePreviewSelection, SHARE_PREVIEW_CONTENTS, type SharePreviewQuery } from '@/lib/share/dev-preview';
import { QUOTE_COMPOSITIONS } from '@/lib/share/quote';
import { renderPoemShare } from '@/lib/share/render.server';
import { renderBibleShare } from '@/lib/share/bible-render.server';
import { renderQuoteShare } from '@/lib/share/quote-render.server';
import { renderWordShare } from '@/lib/share/word-render.server';
import styles from '@/components/share/SharePreview.module.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Day Atlas · Share preview locale',
  robots: { index: false, follow: false },
};

export default async function ShareDevelopmentPreview({ searchParams }: {
  searchParams: Promise<SharePreviewQuery>;
}) {
  if (!isSharePreviewEnabled()) notFound();
  const selection = getSharePreviewSelection(await searchParams);
  const options = { format: selection.format, theme: selection.theme };
  const quote = DEV_QUOTE_CASES.find(fixture => fixture.key === selection.fixture) ?? DEV_QUOTE_CASES[0];
  const word = DEV_WORD_CASES.find(fixture => fixture.key === selection.fixture) ?? DEV_WORD_CASES[0];
  const compositionLabel = QUOTE_COMPOSITIONS[selection.composition].label;
  // Only the selected document/format/theme is rendered; the controls do not alter renderer geometry.
  const documents = {
    poem: {
      description: 'Rabindranath Tagore · Gitanjali, 36 · 5 ottobre 2026',
      title: DEV_POEM.title || DEV_POEM.source,
      filename: `day-atlas-poem-${DEV_POEM.date}`,
      render: () => renderPoemShare(DEV_POEM, options),
    },
    bible: {
      description: 'Luca 10,25–37 · CEI 2008 · 4 ottobre 2026',
      title: DEV_BIBLE.source,
      filename: `day-atlas-bible-${DEV_BIBLE.date}`,
      render: () => renderBibleShare(DEV_BIBLE, options),
    },
    quote: {
      description: quote.label,
      title: `${quote.payload.quoteAuthor} · ${compositionLabel}`,
      filename: `day-atlas-quote-${quote.payload.date}-${selection.composition}`,
      render: () => renderQuoteShare(quote.payload, { ...options, composition: selection.composition }),
    },
    word: {
      description: word.label,
      title: word.payload.lemma,
      filename: `day-atlas-word-${word.payload.date}-${word.key}`,
      render: () => renderWordShare(word.payload, options),
    },
  };
  const document = documents[selection.content];
  const { layout, pages } = await document.render();
  return (
    <main className={`${styles.root} ${garamond.className}`}>
      <header className={styles.header}>
        <span className={`${styles.eyebrow} font-mono`}>Day Atlas · Laboratorio locale</span>
        <h1 className={janeAust.className}>Parole da custodire</h1>
        <p>Scegli contenuto, formato e tema dell’immagine. Ogni anteprima mostra l’immagine finale con il testo completo.</p>
      </header>
      <SharePreviewControls selection={selection} />
      {layout.format === 'story' && (
        <label className={`${styles.safeAreaControl} font-mono`}>
          <input type="checkbox" className={styles.safeAreaToggle} defaultChecked />
          Mostra area sicura Story · 250 px sopra e sotto, 72 px ai lati · guide escluse dai PNG
        </label>
      )}
      <section className={styles.document} data-share-document={selection.content}
        data-share-composition={selection.content === 'quote' ? selection.composition : undefined}
        data-share-fixture={selection.content === 'quote' ? quote.key : selection.content === 'word' ? word.key : undefined}
        data-share-format={layout.format} data-share-theme={layout.theme}>
        <header className={styles.documentHeading}>
          <h2>{SHARE_PREVIEW_CONTENTS[selection.content]}{selection.content === 'quote' ? ` · ${compositionLabel}` : ''}</h2>
          <p>{document.description}</p>
        </header>
        <SharePreviewPages layout={layout} pages={pages} title={document.title} filename={document.filename} />
      </section>
    </main>
  );
}
