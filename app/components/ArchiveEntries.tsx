'use client';

import type { CSSProperties } from 'react';
import type { ArchivioItem, LanguageCode } from '@/lib/types';
import { formatDataItaliana, getMonthNumber, getInitials } from '@/lib/date-utils';
import { getArchiveMonthMood, getArchiveGuidingTheme } from '@/lib/archive-utils';
import ArchivePortrait from './ArchivePortrait';
import ArchiveAuthorName from './ArchiveAuthorName';

export default function ArchiveEntries({ groups, language, today, selectedDate, visitedDates, dateFormatter, isDark, onSelect }: {
  groups: { month: string; items: ArchivioItem[]; count: number; offset: number }[];
  language: LanguageCode; today: string; selectedDate?: string; visitedDates: ReadonlySet<string>;
  dateFormatter: Intl.DateTimeFormat; isDark: boolean; onSelect: (date: string) => void;
}) {
  return <>{
groups.map(({ month: mese, items, count, offset }) => {
              const firstItem = items[0];
              const monthNumber = getMonthNumber(firstItem.data);
              const monthMood = getArchiveMonthMood(firstItem.data, language);

              return (
              <div key={mese} className={`archive-month archive-month-${monthNumber}`}>
                <div className="archive-month-tab">
                  <span className="archive-month-name">{mese}</span>
                  <span className="archive-month-count">{count} {({ IT: ['giornata', 'giornate'], EN: ['day', 'days'], FR: ['journée', 'journées'], DE: ['Tag', 'Tage'], ES: ['día', 'días'], PT: ['dia', 'dias'] }[language])[count === 1 ? 0 : 1]}</span>
                  <span className="archive-month-note">{monthMood}</span>
                </div>
                <ul className="archive-list">
                  {items.map((item, index) => {
                    const isOggi = item.data === today;
                    const isSelezionato = item.data === selectedDate;
                    const isVisited = visitedDates.has(item.data);
                    const guidingTheme = getArchiveGuidingTheme(item.tema_guida);
                    const entryLabel = [item.autore_giorno, guidingTheme, formatDataItaliana(item.data), isVisited ? 'già consultato' : null]
                      .filter(Boolean).join(', ');
                    return (
                      <li key={item.data}>
                        <button data-archive-date={item.data} onClick={() => onSelect(item.data)}
                          aria-label={entryLabel}
                          aria-current={isSelezionato ? 'date' : undefined}
                          className={`archive-entry ${
                            isSelezionato ? 'is-selected text-[#DE6B58]' : isDark ? 'text-[#D2C9B9]' : 'text-[#2A2522]'
                          } ${isOggi ? 'is-today' : ''} ${isVisited ? 'is-visited' : ''}`}
                          style={{ '--archive-entry-delay': `${80 + Math.min(index, 7) * 34}ms` } as CSSProperties}>
                          <ArchivePortrait key={item.foto_autore_url || 'initials'} source={item.foto_autore_url} initials={getInitials(item.autore_giorno).slice(0, 2)} eager={offset + index < 8} position={item.authorArchivePosition} />
                          <span className="archive-entry-copy">
                            <ArchiveAuthorName name={item.autore_giorno} />
                            {guidingTheme && <span className="archive-entry-theme">{guidingTheme}</span>}
                          </span>
                          <span className="archive-entry-date">
                            {dateFormatter.format(new Date(`${item.data}T12:00:00Z`))}
                            {isOggi && <span className="archive-entry-today">{({ IT: 'Oggi', EN: 'Today', FR: 'Aujourd’hui', DE: 'Heute', ES: 'Hoy', PT: 'Hoje' }[language])}</span>}
                          </span>
                          <span className="archive-entry-chevron" aria-hidden="true">›</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
              );
            })
  }</>;
}
