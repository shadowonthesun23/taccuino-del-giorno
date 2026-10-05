import Link from 'next/link';
import { DEV_QUOTE_CASES } from '@/lib/share/dev-quote-fixture';
import { DEV_WORD_CASES } from '@/lib/share/dev-word-fixture';
import { getSharePreviewHref, SHARE_PREVIEW_CONTENTS, type SharePreviewSelection } from '@/lib/share/dev-preview';
import { QUOTE_COMPOSITIONS } from '@/lib/share/quote';
import styles from './SharePreview.module.css';

function Choices<Key extends keyof SharePreviewSelection>({
  selection, field, label, choices,
}: {
  selection: SharePreviewSelection;
  field: Key;
  label: string;
  choices: readonly { value: SharePreviewSelection[Key]; label: string }[];
}) {
  return (
    <div className={styles.controlGroup}>
      <span className={styles.controlLabel}>{label}</span>
      <nav className={styles.tabs} aria-label={label} data-preview-control={field}>
        {choices.map(choice => (
          <Link key={choice.value} href={getSharePreviewHref(selection, { [field]: choice.value })}
            prefetch={false} scroll={false} className={styles.tab}
            aria-current={selection[field] === choice.value ? 'page' : undefined}>
            {choice.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function SharePreviewControls({ selection }: { selection: SharePreviewSelection }) {
  return (
    <div className={styles.controls}>
      <Choices selection={selection} field="content" label="Contenuto"
        choices={(['poem', 'bible', 'quote', 'word'] as const).map(value => ({ value, label: SHARE_PREVIEW_CONTENTS[value] }))} />
      {selection.content === 'quote' && (
        <Choices selection={selection} field="composition" label="Composizione"
          choices={(['editorial', 'signature'] as const).map(value => ({ value, label: QUOTE_COMPOSITIONS[value].label }))} />
      )}
      {selection.content === 'word' && (
        <Choices selection={selection} field="fixture" label="Esempio"
          choices={DEV_WORD_CASES.map(fixture => ({ value: fixture.key, label: fixture.label }))} />
      )}
      <Choices selection={selection} field="format" label="Formato"
        choices={[{ value: 'post', label: 'Post' }, { value: 'story', label: 'Story' }]} />
      <Choices selection={selection} field="theme" label="Tema immagine"
        choices={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      {selection.content === 'quote' && (
        <Choices selection={selection} field="fixture" label="Esempio"
          choices={DEV_QUOTE_CASES.map(fixture => ({ value: fixture.key, label: fixture.payload.quoteAuthor }))} />
      )}
    </div>
  );
}
