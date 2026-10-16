'use client';

import type { ComponentProps } from 'react';
import type ArchiveEntries from '@/app/components/ArchiveEntries';
import ArchivePortrait from '@/app/components/ArchivePortrait';
import { getArchiveGuidingTheme } from '@/lib/archive-utils';
import { getInitials } from '@/lib/date-utils';
import { usePrototypeLanguage } from './PrototypeLanguage';
import styles from './prototype.module.css';

type Props = Pick<ComponentProps<typeof ArchiveEntries>, 'groups' | 'today' | 'selectedDate' | 'visitedDates' | 'dateFormatter' | 'onSelect'>;

// Presentation only: the existing archive owns search, batches and navigation.
export default function CompactArchiveEntries({ groups, today, selectedDate, visitedDates, dateFormatter, onSelect }: Props) {
  const { p } = usePrototypeLanguage();
  return <div className={styles.compactArchive}>
    {groups.map(({ month, items, count, offset }) => <section key={month} className={styles.compactMonth} aria-label={month}>
      <header className={styles.compactMonthHeading}>
        <h3>{month}</h3><span>{count} {p(count === 1 ? 'giornata' : 'giornate')}</span>
      </header>
      <ul className={styles.compactArchiveList}>
        {items.map((item, index) => {
          const theme = getArchiveGuidingTheme(item.tema_guida);
          const visited = visitedDates.has(item.data);
          return <li key={item.data}>
            <button type="button" className={styles.compactArchiveEntry} data-archive-date={item.data}
              aria-current={item.data === selectedDate ? 'date' : undefined}
              aria-label={[item.autore_giorno, theme, dateFormatter.format(new Date(`${item.data}T12:00:00Z`)), item.data === today ? p('Oggi') : null, visited ? p('già consultato') : null].filter(Boolean).join(', ')}
              onClick={() => onSelect(item.data)}>
              <span className={styles.compactPortrait}>
                <ArchivePortrait key={item.foto_autore_url || 'initials'} source={item.foto_autore_url}
                  initials={getInitials(item.autore_giorno).slice(0, 2)} position={item.authorArchivePosition}
                  eager={offset + index < 3} />
              </span>
              <span className={styles.compactArchiveCopy}>
                <span className={styles.compactArchiveDateLine}>
                  <time dateTime={item.data} className={styles.compactArchiveDate}>{dateFormatter.format(new Date(`${item.data}T12:00:00Z`))}</time>
                  {item.data === today ? <span className={styles.compactArchiveToday}>{p('Oggi')}</span> : null}
                </span>
                <span className={styles.compactArchiveName}>{item.autore_giorno}</span>
                {theme ? <span className={styles.compactArchiveTheme}>{theme}</span> : null}
              </span>
            </button>
          </li>;
        })}
      </ul>
    </section>)}
  </div>;
}
