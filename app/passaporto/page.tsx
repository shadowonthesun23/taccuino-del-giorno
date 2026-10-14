import type { CSSProperties, ReactNode } from 'react';
import { createClient } from '@supabase/supabase-js';
import { getAuthorMetadata, type AuthorMetadata } from '@/lib/author-metadata';
import { sanitizeAuthorDescription } from '@/lib/author-description';
import { getRomeDateIso } from '@/lib/date-utils';
import { resolvePublishedEditorialDay } from '@/lib/editorial-day';
import { getEditorialAuthorImage, getEditorialAuthorSource, sanitizeEditorialMediaOverrides } from '@/lib/editorial-media';
import { garamond, janeAust } from '@/lib/fonts';
import { normalizeGuidingTheme } from '@/lib/guiding-theme';
import type { DatiTaccuino } from '@/lib/types';
import PassportPortrait from './PassportPortrait';
import PrintableZineButton from './PrintableZineButton';
import { getPassportTrace, PASSPORT_IMPOSITION, selectEvents, selectProse, selectVerses, type PrintExcerpt } from './content';
import styles from './passaporto.module.css';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

async function getPassportData(dataIso: string) {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
  );
  const [day, media, content] = await Promise.all([
    supabase.from('contenuti_giornalieri')
      .select('data, data_odierna, generation_mode, autore_giorno, breve_descrizione, tema_guida, citazione, parola_giorno, santi, avvenimenti, traccia_giorno, poesia, bibbia, musica')
      .eq('data', dataIso).single(),
    supabase.from('editorial_media_overrides').select('overrides, crops').eq('data', dataIso).maybeSingle(),
    supabase.from('editorial_content_overrides').select('overrides').eq('data', dataIso).maybeSingle(),
  ]);
  if (day.error || !day.data) throw new Error('Nessun contenuto disponibile per questa data.');
  // Fail visibly rather than printing an automatic day in place of the approved edition.
  if (media.error || content.error) throw new Error('Impossibile caricare l’edizione editoriale. Riprova tra poco.');

  const overrides = sanitizeEditorialMediaOverrides(media.data?.overrides);
  const hasSavedPortrait = Boolean(getEditorialAuthorImage(overrides, null));
  const metadata: AuthorMetadata = hasSavedPortrait
    ? { imageUrl: null, birthDate: null, deathDate: null, gender: 'unknown' }
    : await getAuthorMetadata(day.data.autore_giorno);
  const resolved = resolvePublishedEditorialDay(
    day.data as DatiTaccuino, content.data?.overrides, overrides, media.data?.crops, metadata,
  );
  return {
    data: resolved.data,
    portraitSource: getEditorialAuthorSource(resolved.media, metadata.imageUrl),
    authorCrop: resolved.crops.autore ?? null,
  };
}

function excerptNote(excerpt: PrintExcerpt) {
  return excerpt.excerpt ? <span className={styles.excerptNote}>Estratto</span> : null;
}

function prose(excerpt: PrintExcerpt, className = '') {
  return <div className={className}><p>{excerpt.text}</p>{excerptNote(excerpt)}</div>;
}

export default async function PassportPage({ searchParams }: {
  searchParams: Promise<{ data?: string | string[] }>;
}) {
  const params = await searchParams;
  const parameter = Array.isArray(params.data) ? params.data[0] : params.data;
  const dataIso = parameter && /^\d{4}-\d{2}-\d{2}$/.test(parameter) ? parameter : getRomeDateIso();
  let payload: Awaited<ReturnType<typeof getPassportData>>;
  try {
    payload = await getPassportData(dataIso);
  } catch (error) {
    return <main className={[styles.error, garamond.className].join(' ')}>
      {error instanceof Error ? error.message : 'Errore nel caricamento del passaporto.'}
    </main>;
  }

  const { data, portraitSource, authorCrop } = payload;
  const initials = data.autore_giorno.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'DA';
  const code = 'DA-' + dataIso.replace(/-/g, '') + '-' + initials;
  const date = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Rome' })
    .format(new Date(dataIso + 'T12:00:00Z'));
  const theme = normalizeGuidingTheme(data.tema_guida);
  const trace = getPassportTrace(data.traccia_giorno);
  const events = selectEvents(data.avvenimenti, Boolean(trace));
  const biography = selectProse(sanitizeAuthorDescription(data.breve_descrizione), 390);
  const quote = selectProse(data.citazione.testo, 420);
  const poem = selectVerses(data.poesia.testo);
  const bible = selectProse(data.bibbia.testo, 620);
  const bibleNote = selectProse(data.bibbia.nota, 180);
  const saints = data.santi.slice(0, 1);
  const targetId = 'daily-zine-print-sheet';
  const faces: { label: string; className?: string; content: ReactNode }[] = [
    {
      label: 'Copertina', className: styles.coverPage, content: <div className={styles.cover}>
        <img className={styles.coverSeal} src="/brand/day-atlas/seals/seal-day.png" alt="Sigillo Day Atlas" width={1254} height={1254} />
        <h2 className={styles.coverTitle}>Passaporto<br /><span>del giorno</span></h2>
        <p className={styles.coverDate}>{date}</p>
        {theme && <div className={styles.coverTheme}><span className={styles.metadata}>Tema guida</span><p>{theme}</p></div>}
        <div className={styles.coverFoot}><p className={styles.coverMotto}>Il giorno da custodire</p><p className={styles.metadata}>{code}</p></div>
      </div>,
    },
    {
      label: 'Figura del giorno', className: styles.authorPage, content: <>
        <PassportPortrait key={data.foto_autore_url} source={data.foto_autore_url} fallbackSource={portraitSource} crop={authorCrop} name={data.autore_giorno} initials={initials} />
        <h2 className={styles.authorName}>{data.autore_giorno}</h2>
        {prose(biography, styles.biography)}
      </>,
    },
    {
      label: 'Citazione', className: styles.quotePage, content: <>
        <span className={styles.quoteMark} aria-hidden="true">“</span>
        <blockquote className={styles.quoteText}>{quote.text}</blockquote>
        {excerptNote(quote)}
        <div className={styles.attribution}><p>{data.citazione.autore}</p><p className={styles.source}>{data.citazione.fonte}</p></div>
      </>,
    },
    {
      label: 'Parola e Santo', className: styles.wordSaintsPage, content: <>
        <section className={styles.wordEntry}>
          <h2>{data.parola_giorno.parola}</h2>
          {prose(selectProse(data.parola_giorno.etimologia, 160), styles.etymology)}
          {prose(selectProse(data.parola_giorno.definizione, 200))}
        </section>
        <section className={styles.saintEntry}>
          <span className={styles.metadata}>Memoria del santo</span>
          {saints.map(saint => <div key={saint.nome}>
            <h2 className={styles.saintName}>{saint.nome}</h2>
            <p className={styles.source}>{[saint.ruolo, saint.anni].filter(Boolean).join(' · ')}</p>
            {prose(selectProse(saint.biografia, 180))}
          </div>)}
          {data.santi.length > 1 && <p className={styles.excerptNote}>Una memoria scelta tra i santi di oggi.</p>}
        </section>
      </>,
    },
    {
      label: 'Accadde oggi', className: trace ? styles.eventsWithTrace : styles.eventsWithoutTrace, content: <>
        <ol className={styles.events}>
          {events.items.map((event, index) => <li key={index}>
            {event.year && <span className={styles.eventYear}>{event.year}</span>}
            <p>{event.body.text}</p>
          </li>)}
        </ol>
        {events.excerpt && <p className={styles.excerptNote}>Selezione di avvenimenti · estratti</p>}
        {trace && <section className={styles.trace}>
          <span className={styles.metadata}>Traccia del giorno</span>
          <h2>{trace.title}</h2>
          {trace.dateLabel && <p className={styles.traceDate}>{trace.dateLabel}</p>}
          {trace.description && prose(selectProse(trace.description, 180))}
          <p className={styles.source}>{[trace.source, trace.credit].filter(Boolean).join(' · ')}</p>
        </section>}
      </>,
    },
    {
      label: 'Poesia', content: <>
        <h2>{data.poesia.autore}</h2>
        <p className={styles.source}>{data.poesia.fonte}</p>
        {excerptNote(poem)}
        <p className={styles.poem}>{poem.text}</p>
      </>,
    },
    {
      label: 'Bibbia', content: <>
        <h2>{data.bibbia.fonte}</h2>
        {excerptNote(bible)}
        <p className={styles.bibleText}>{bible.text}</p>
        {!bible.excerpt && !bibleNote.excerpt && bible.text.length + bibleNote.text.length < 530 && bibleNote.text
          ? <p className={styles.editorialNote}>{bibleNote.text}</p> : null}
      </>,
    },
    {
      label: 'Musica', className: styles.musicPage, content: <>
        <div className={styles.musicEntry}><h2>{data.musica.brano}</h2><p className={styles.musicAuthor}>{data.musica.autore}</p>
          {data.musica.genere && <p className={styles.metadata}>{data.musica.genere}</p>}
          {prose(selectProse(data.musica.motivo, 240), styles.musicReason)}
        </div>
        <footer className={styles.colophon}>
          <img src="/brand/day-atlas/seals/seal-editorial.png" alt="Day Atlas" width={1254} height={1254} />
          <p>Il giorno da custodire</p>
          <p className={styles.source}>A cura di Antonello</p>
          <p className={styles.metadata}>Edizione {dataIso}<br />Otto facciate · un solo foglio</p>
        </footer>
      </>,
    },
  ];

  return <main className={[styles.page, garamond.className].join(' ')} style={{ '--passport-display-font': janeAust.style.fontFamily } as CSSProperties}>
    <header className={styles.toolbar}>
      <div><h1>Passaporto del giorno</h1><p>Un piccolo libro da stampare, piegare e custodire.</p></div>
      <PrintableZineButton targetId={targetId} filename={'day-atlas-passaporto-' + dataIso + '.pdf'} />
    </header>
    <p className={styles.printNotes}>A4 orizzontale · un solo lato · scala 100% · facciata 74,25 × 105 mm</p>
    <div className={styles.sheetWrap}>
      <article id={targetId} className={styles.zineSheet} aria-label={'Anteprima di lettura del Passaporto del giorno: ' + date}>
        <div className={styles.foldGuides} aria-hidden="true"><span /><span /><span /><i /></div>
        {faces.map((face, index) => {
          const page = index + 1;
          const printOrder = PASSPORT_IMPOSITION.findIndex(position => position.page === page);
          const printRotation = PASSPORT_IMPOSITION[printOrder].inverted ? '180deg' : '0deg';
          return <section key={page} data-passport-page={page} className={[styles.zinePage, face.className ?? ''].join(' ')}
            style={{ '--passport-print-order': printOrder, '--passport-print-rotation': printRotation } as CSSProperties}
            aria-label={'Facciata ' + page + ': ' + face.label}>
            <div className={styles.zinePageInner}>
              {page !== 1 && <span className={styles.sectionLabel}>{face.label}</span>}
              <div className={styles.pageContent} data-passport-content>{face.content}</div>
              {page !== 1 && <footer className={styles.folio}><span>Day Atlas</span><span>{String(page).padStart(2, '0')}</span></footer>}
            </div>
          </section>;
        })}
      </article>
    </div>
  </main>;
}
