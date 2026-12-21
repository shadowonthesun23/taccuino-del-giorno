'use client';

import { useMemo, useState, type ChangeEvent } from 'react';
import { ShareButton } from '@/components/share/ShareButton';
import { getPublicShareUrl } from '@/lib/public-urls';
import { readEditorialImageFile } from '@/lib/editorial-image-upload';
import { QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH } from '@/lib/share/quote-portrait';
import styles from './social.module.css';
import NotionCitationPicker, { type NotionCitation } from './NotionCitationPicker';

type PersonalKind = 'citazione' | 'poesia';

function formatPreviewDate(date: string) {
  const parsed = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(parsed);
}

export default function PersonalTextComposer({ isDark, date }: { isDark: boolean; date: string }) {
  const [title, setTitle] = useState('Un pensiero da custodire');
  const [text, setText] = useState('');
  const [author, setAuthor] = useState('');
  const [source, setSource] = useState('');
  const [kind, setKind] = useState<PersonalKind>('citazione');
  const [fontSize, setFontSize] = useState(40);
  const [hideHeading, setHideHeading] = useState(false);
  const [hideHeadingAuthor, setHideHeadingAuthor] = useState(false);
  const [hideFooterDate, setHideFooterDate] = useState(false);
  const [showEyebrow, setShowEyebrow] = useState(true);
  const [eyebrowText, setEyebrowText] = useState('');
  const [eyebrowFont, setEyebrowFont] = useState<'display' | 'editorial' | 'mono'>('mono');
  const [eyebrowSize, setEyebrowSize] = useState(22);
  const [signatureMode, setSignatureMode] = useState<'none' | 'jane' | 'image'>('none');
  const [signatureImage, setSignatureImage] = useState('');
  const [signatureUpload, setSignatureUpload] = useState({ busy: false, error: '' });
  const personalPayload = useMemo(() => ({
    type: 'poem' as const,
    personal: true as const,
    label: kind === 'poesia' ? 'Poesia personale' : 'Testo personale',
    title: title.trim(),
    author: author.trim(),
    body: text.trim(),
    source: source.trim(),
    ...(hideHeading ? { hideHeading: true as const } : {}),
    ...(hideHeadingAuthor ? { hideHeadingAuthor: true as const } : {}),
    ...(hideFooterDate ? { hideFooterDate: true as const } : {}),
    personalEyebrow: {
      text: eyebrowText.trim() || (kind === 'poesia' ? 'Poesia personale' : 'Testo personale'),
      font: eyebrowFont,
      fontSize: eyebrowSize,
      ...(!showEyebrow ? { hidden: true as const } : {}),
    },
    ...(signatureMode === 'jane' && author.trim() ? { personalSignature: { type: 'text' as const, text: author.trim() } } : {}),
    ...(signatureMode === 'image' && signatureImage ? { personalSignature: { type: 'image' as const, imageDataUrl: signatureImage } } : {}),
    date,
    url: getPublicShareUrl('poem', date),
    seal: 'editorial' as const,
  }), [author, date, eyebrowFont, eyebrowSize, eyebrowText, hideFooterDate, hideHeading, hideHeadingAuthor, kind, signatureImage, signatureMode, showEyebrow, source, text, title]);

  function importCitation(citation: NotionCitation) {
    setTitle(citation.title.slice(0, 100));
    setAuthor(citation.author.slice(0, 160));
    setText(citation.quote.slice(0, 16_000));
    setSource(citation.source.slice(0, 1_000));
    setKind('citazione');
  }

  async function uploadSignature(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.type !== 'image/png' && file.type !== 'image/webp') {
      setSignatureUpload({ busy: false, error: 'Scegli un file PNG o WebP con sfondo trasparente.' });
      return;
    }
    setSignatureUpload({ busy: true, error: '' });
    try {
      const imageDataUrl = await readEditorialImageFile(file, ['image/png', 'image/webp'], {
        preserveTransparency: true, maxDimension: 1200, maxDataUrlLength: QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH,
      });
      setSignatureImage(imageDataUrl);
      setSignatureUpload({ busy: false, error: '' });
    } catch (error) {
      setSignatureUpload({ busy: false, error: error instanceof Error ? error.message : 'Non riesco a leggere la firma.' });
    }
  }

  const eyebrowPreview = eyebrowText.trim() || (kind === 'poesia' ? 'Poesia personale' : 'Testo personale');

  return <section className={styles.quotesSection} aria-labelledby="citazioni-heading">
    <div className={styles.editorialIntro}><h2 id="citazioni-heading">Citazioni</h2><p>Le tue frasi salvate, in una card Day Atlas pronta per i social: scegli la citazione, guarda l’anteprima, personalizza ed esporta.</p></div>

    <div className={styles.quoteStep}>
      <div className={styles.quoteStepHead}><span>1</span><div><h3>La citazione</h3><p>Sceglila dalla tua raccolta Notion oppure scrivila o incollala tu.</p></div></div>
      <NotionCitationPicker onSelect={importCitation} />
      <div className={styles.personalFields}>
        <label className={styles.personalBody}>Il tuo testo
          <textarea value={text} maxLength={16000} rows={7} onChange={event => setText(event.target.value)} placeholder="Scrivi o incolla qui la citazione…" />
          <small className={styles.optionHelp}>Il testo principale della card. Se è lungo, nell’export viene impaginato in più pagine.</small>
        </label>
        <label>Titolo
          <input value={title} maxLength={100} onChange={event => setTitle(event.target.value)} placeholder="Un pensiero da custodire" />
          <small className={styles.optionHelp}>L’intestazione in alto nella card, sopra il testo.</small>
        </label>
        <label>Firma o autore
          <input value={author} maxLength={160} onChange={event => setAuthor(event.target.value)} placeholder="Facoltativo" />
          <small className={styles.optionHelp}>Chi ha scritto la frase: compare sotto il titolo e, se vuoi, come firma in fondo.</small>
        </label>
        <label>Fonte / riferimento
          <input value={source} maxLength={1000} onChange={event => setSource(event.target.value)} placeholder="Facoltativa" />
          <small className={styles.optionHelp}>L’opera o il riferimento da cui viene la citazione, mostrato in piccolo nella card.</small>
        </label>
      </div>
    </div>

    <div className={styles.quoteStep}>
      <div className={styles.quoteStepHead}><span>2</span><div><h3>Anteprima della card</h3><p>Si aggiorna mentre modifichi. Fondo, texture e formato Post o Story si scelgono nella finestra di esportazione, al passo 3.</p></div></div>
      <div className={styles.quotePreview} aria-label="Anteprima della card">
        {showEyebrow ? <p className={styles.quotePreviewEyebrow} style={{ fontSize: Math.max(10, Math.round(eyebrowSize * 0.6)) }}>{eyebrowPreview}</p> : null}
        {!hideHeading && title.trim() ? <p className={styles.quotePreviewTitle}>{title.trim()}</p> : null}
        {!hideHeading && !hideHeadingAuthor && author.trim() ? <p className={styles.quotePreviewAuthor}>{author.trim()}</p> : null}
        <p className={styles.quotePreviewText} style={{ fontSize: Math.max(15, Math.round(fontSize * 0.55)) }}>
          {text.trim() || 'La tua citazione comparirà qui appena la scegli da Notion o la incolli.'}
        </p>
        {signatureMode === 'jane' && author.trim() ? <p className={styles.quotePreviewSignature}>{author.trim()}</p> : null}
        {signatureMode === 'image' && signatureImage ? <img className={styles.quotePreviewSignatureImage} src={signatureImage} alt="Firma caricata" /> : null}
        {source.trim() ? <p className={styles.quotePreviewSource}>{source.trim()}</p> : null}
        {!hideFooterDate ? <p className={styles.quotePreviewFooter}>Day Atlas · {formatPreviewDate(date)}</p> : null}
      </div>
    </div>

    <div className={styles.quoteStep}>
      <div className={styles.quoteStepHead}><span>3</span><div><h3>Personalizzazione ed export</h3><p>Le opzioni sono raggruppate per funzione: ognuna dice in una riga cosa fa.</p></div></div>

      <fieldset className={styles.optionGroup}>
        <legend>Formato</legend>
        <div className={styles.personalFields}>
          <label>Tipo di card
            <select value={kind} onChange={event => setKind(event.target.value as PersonalKind)}><option value="citazione">Citazione</option><option value="poesia">Poesia / testo libero</option></select>
            <small className={styles.optionHelp}>Cambia l’etichetta predefinita in alto: «Testo personale» o «Poesia personale».</small>
          </label>
          <label className={styles.personalSize}>Grandezza del testo <output>{fontSize} px</output>
            <input type="range" min="22" max="56" step="1" value={fontSize} onChange={event => setFontSize(Number(event.target.value))} />
            <small className={styles.optionHelp}>Quanto è grande la citazione nella card esportata.</small>
          </label>
        </div>
      </fieldset>

      <fieldset className={styles.optionGroup}>
        <legend>Intestazione e piè di pagina</legend>
        <div className={styles.personalFields}>
          <label className={styles.personalHeadingToggle}><input type="checkbox" checked={hideHeading} onChange={event => setHideHeading(event.target.checked)} />
            <span>Nascondi titolo e autore in alto<small className={styles.optionHelp}>La card parte direttamente dalla citazione, senza intestazione.</small></span></label>
          <label className={styles.personalHeadingToggle}><input type="checkbox" checked={hideHeadingAuthor} disabled={hideHeading} onChange={event => setHideHeadingAuthor(event.target.checked)} />
            <span>Nascondi la firma sotto il titolo<small className={styles.optionHelp}>Resta il titolo, ma senza il nome dell’autore sotto di esso.</small></span></label>
          <label className={styles.personalHeadingToggle}><input type="checkbox" checked={hideFooterDate} onChange={event => setHideFooterDate(event.target.checked)} />
            <span>Nascondi la data nel footer<small className={styles.optionHelp}>Toglie la data in basso nella card, per una frase senza tempo.</small></span></label>
        </div>
      </fieldset>

      <fieldset className={styles.optionGroup}>
        <legend>Etichetta in alto</legend>
        <div className={styles.personalFields}>
          <label className={styles.personalHeadingToggle}><input type="checkbox" checked={showEyebrow} onChange={event => setShowEyebrow(event.target.checked)} />
            <span>Mostra l’etichetta in alto<small className={styles.optionHelp}>La piccola scritta sopra il titolo, come «Testo personale».</small></span></label>
          <label>Testo dell’etichetta
            <input value={eyebrowText} maxLength={100} disabled={!showEyebrow} onChange={event => setEyebrowText(event.target.value)} placeholder={kind === 'poesia' ? 'Poesia personale' : 'Testo personale'} />
            <small className={styles.optionHelp}>Se lo lasci vuoto, usa quello predefinito del tipo di card.</small>
          </label>
          <label>Font dell’etichetta
            <select value={eyebrowFont} disabled={!showEyebrow} onChange={event => setEyebrowFont(event.target.value as 'display' | 'editorial' | 'mono')}>
              <option value="mono">Mono</option><option value="editorial">IM Fell Double Pica</option><option value="display">Jane Austen</option>
            </select>
            <small className={styles.optionHelp}>Il carattere della piccola scritta in alto.</small>
          </label>
          <label className={styles.personalSize}>Dimensione etichetta <output>{eyebrowSize} px</output>
            <input type="range" min="10" max="48" step="1" value={eyebrowSize} disabled={!showEyebrow} onChange={event => setEyebrowSize(Number(event.target.value))} />
            <small className={styles.optionHelp}>Quanto è grande l’etichetta in alto nella card.</small>
          </label>
        </div>
      </fieldset>

      <fieldset className={styles.optionGroup}>
        <legend>Firma in fondo</legend>
        <div className={styles.personalFields}>
          <label>Firma alla fine della poesia
            <select value={signatureMode} onChange={event => setSignatureMode(event.target.value as 'none' | 'jane' | 'image')}>
              <option value="none">Nessuna firma</option><option value="jane">Nome in Jane Austen</option><option value="image">Firma da immagine</option>
            </select>
            <small className={styles.optionHelp}>Aggiunge una firma sotto la citazione: il nome dell’autore in carattere Jane Austen, oppure una tua immagine.</small>
          </label>
          {signatureMode === 'jane' && !author.trim() ? <p className={styles.personalHint}>Inserisci il nome nel campo “Firma o autore” al passo 1 per aggiungerlo in fondo.</p> : null}
          {signatureMode === 'image' ? <div className={styles.signatureUpload}>
            <label>Carica firma PNG o WebP<input type="file" accept="image/png,image/webp" onChange={event => void uploadSignature(event)} /></label>
            <p>Usa un’immagine con sfondo trasparente. La firma verrà mantenuta sopra il fondo scelto per l’export.</p>
            {signatureUpload.busy ? <span role="status">Preparo la firma…</span> : null}
            {signatureUpload.error ? <span role="alert">{signatureUpload.error}</span> : null}
            {signatureImage ? <div className={styles.signaturePreview}><img src={signatureImage} alt="Anteprima della firma caricata" /><button type="button" onClick={() => setSignatureImage('')}>Rimuovi firma</button></div> : null}
          </div> : null}
        </div>
      </fieldset>

      <fieldset className={styles.optionGroup}>
        <legend>Esportazione</legend>
        {text.trim() ? <div className={styles.personalExport}>
          <p>Apri l’anteprima di esportazione per scegliere formato Post o Story, fondo, texture e scaricare l’immagine. Il testo verrà impaginato in più pagine se serve.</p>
          <ShareButton type="poem" payload={personalPayload} date={date} isDark={isDark} lingua="IT" personalBodyFontSize={fontSize}
            triggerLabel={signatureUpload.busy ? 'Preparo la firma…' : 'Apri anteprima ed esporta'}
            triggerClassName="social-personal-open-preview" triggerDisabled={signatureUpload.busy} />
        </div> : <p className={styles.personalHint}>Inserisci la citazione al passo 1 per preparare l’esportazione.</p>}
      </fieldset>
    </div>
  </section>;
}
