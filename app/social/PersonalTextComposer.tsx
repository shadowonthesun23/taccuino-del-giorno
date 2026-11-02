'use client';

import { useMemo, useState, type ChangeEvent } from 'react';
import { ShareButton } from '@/components/share/ShareButton';
import { getPublicShareUrl } from '@/lib/public-urls';
import { readEditorialImageFile } from '@/lib/editorial-image-upload';
import { QUOTE_SIGNATURE_MAX_DATA_URL_LENGTH } from '@/lib/share/quote-portrait';
import styles from './social.module.css';
import NotionCitationPicker, { type NotionCitation } from './NotionCitationPicker';

type PersonalKind = 'citazione' | 'poesia';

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

  return <section className={styles.personalComposer} aria-labelledby="personal-text-heading">
    <div className={styles.editorialIntro}><h2 id="personal-text-heading">I miei testi</h2><p>Componi una citazione, una poesia o un pensiero e scaricalo in Post o Story.</p></div>
    <NotionCitationPicker onSelect={importCitation} />
    <div className={styles.personalFields}>
      <label>Tipo di card<select value={kind} onChange={event => setKind(event.target.value as PersonalKind)}><option value="citazione">Citazione</option><option value="poesia">Poesia / testo libero</option></select></label>
      <label>Titolo<input value={title} maxLength={100} onChange={event => setTitle(event.target.value)} placeholder="Un pensiero da custodire" /></label>
      <label className={styles.personalSize}>Grandezza del testo <output>{fontSize} px</output><input type="range" min="22" max="56" step="1" value={fontSize} onChange={event => setFontSize(Number(event.target.value))} /></label>
      <label className={styles.personalBody}>Il tuo testo<textarea value={text} maxLength={16000} rows={7} onChange={event => setText(event.target.value)} placeholder="Scrivi o incolla qui il tuo testo…" /></label>
      <label>Firma o autore<input value={author} maxLength={160} onChange={event => setAuthor(event.target.value)} placeholder="Facoltativo" /></label>
      <label>Fonte / riferimento<input value={source} maxLength={1000} onChange={event => setSource(event.target.value)} placeholder="Facoltativa" /></label>
      <label className={styles.personalHeadingToggle}><input type="checkbox" checked={hideHeading} onChange={event => setHideHeading(event.target.checked)} />Nascondi titolo e autore in alto</label>
      <label className={styles.personalHeadingToggle}><input type="checkbox" checked={hideHeadingAuthor} disabled={hideHeading} onChange={event => setHideHeadingAuthor(event.target.checked)} />Nascondi la firma sotto il titolo</label>
      <label className={styles.personalHeadingToggle}><input type="checkbox" checked={hideFooterDate} onChange={event => setHideFooterDate(event.target.checked)} />Nascondi la data nel footer</label>
      <label className={styles.personalHeadingToggle}><input type="checkbox" checked={showEyebrow} onChange={event => setShowEyebrow(event.target.checked)} />Mostra l’etichetta in alto</label>
      <label>Testo dell’etichetta<input value={eyebrowText} maxLength={100} disabled={!showEyebrow} onChange={event => setEyebrowText(event.target.value)} placeholder={kind === 'poesia' ? 'Poesia personale' : 'Testo personale'} /></label>
      <label>Font dell’etichetta<select value={eyebrowFont} disabled={!showEyebrow} onChange={event => setEyebrowFont(event.target.value as 'display' | 'editorial' | 'mono')}>
        <option value="mono">Mono</option><option value="editorial">IM Fell Double Pica</option><option value="display">Jane Austen</option>
      </select></label>
      <label className={styles.personalSize}>Dimensione etichetta <output>{eyebrowSize} px</output><input type="range" min="10" max="48" step="1" value={eyebrowSize} disabled={!showEyebrow} onChange={event => setEyebrowSize(Number(event.target.value))} /></label>
      <label>Firma alla fine della poesia<select value={signatureMode} onChange={event => setSignatureMode(event.target.value as 'none' | 'jane' | 'image')}>
        <option value="none">Nessuna firma</option><option value="jane">Nome in Jane Austen</option><option value="image">Firma da immagine</option>
      </select></label>
      {signatureMode === 'jane' && !author.trim() ? <p className={styles.personalHint}>Inserisci il nome nel campo “Firma o autore” per aggiungerlo in fondo.</p> : null}
      {signatureMode === 'image' ? <div className={styles.signatureUpload}>
        <label>Carica firma PNG o WebP<input type="file" accept="image/png,image/webp" onChange={event => void uploadSignature(event)} /></label>
        <p>Usa un’immagine con sfondo trasparente. La firma verrà mantenuta sopra il fondo scelto per l’export.</p>
        {signatureUpload.busy ? <span role="status">Preparo la firma…</span> : null}
        {signatureUpload.error ? <span role="alert">{signatureUpload.error}</span> : null}
        {signatureImage ? <div className={styles.signaturePreview}><img src={signatureImage} alt="Anteprima della firma caricata" /><button type="button" onClick={() => setSignatureImage('')}>Rimuovi firma</button></div> : null}
      </div> : null}
    </div>
    {text.trim() ? <div className={styles.personalExport}>
      <p>Apri l’anteprima per scegliere Post o Story, il fondo, la texture e le altre opzioni di esportazione. Il testo verrà impaginato in più pagine se serve.</p>
      <ShareButton type="poem" payload={personalPayload} date={date} isDark={isDark} lingua="IT" personalBodyFontSize={fontSize}
        triggerLabel={signatureUpload.busy ? 'Preparo la firma…' : 'Apri anteprima ed esporta'}
        triggerClassName="social-personal-open-preview" triggerDisabled={signatureUpload.busy} />
    </div> : <p className={styles.personalHint}>Inserisci il testo per preparare l’anteprima e le opzioni di esportazione.</p>}
  </section>;
}
