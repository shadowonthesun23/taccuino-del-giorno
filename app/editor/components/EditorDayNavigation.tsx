'use client';

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { getRomeDateIso } from '@/lib/date-utils';
import {
  editorDateLabel, editorMonthDays, editorMonthLabel, isEditorNavigationDate,
  moveEditorDay, moveEditorMonth, searchEditorDays, type EditorDayIndexItem,
} from '@/lib/editor-day-navigation';
import styles from './EditorDayNavigation.module.css';

type DayIndexState = { status: 'loading' | 'ready' | 'error'; days: EditorDayIndexItem[] };

function positionCalendar(popover: HTMLDivElement | null, control: HTMLDivElement | null) {
  if (!popover || !control) return;
  const anchor = control.getBoundingClientRect();
  const box = popover.getBoundingClientRect();
  const margin = 14;
  const below = anchor.bottom + 8;
  const top = below + box.height <= window.innerHeight - margin ? below : anchor.top - box.height - 8;
  popover.style.left = `${Math.max(margin, Math.min(anchor.left, window.innerWidth - box.width - margin))}px`;
  popover.style.top = `${Math.max(margin, Math.min(top, window.innerHeight - box.height - margin))}px`;
}

async function fetchDayIndex(): Promise<EditorDayIndexItem[]> {
  const response = await fetch('/api/editor/day-index', { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error('Indice non disponibile');
  const days: unknown = await response.json();
  if (!Array.isArray(days) || !days.every((day) => day && isEditorNavigationDate(day.data) && typeof day.autore_giorno === 'string')) {
    throw new Error('Indice non valido');
  }
  return days.map((day) => ({ data: day.data, autore_giorno: day.autore_giorno }));
}

// Owned by EditorPage: switching workspace areas does not discard or refetch the index.
export function useEditorDayIndex(enabled: boolean) {
  const [index, setIndex] = useState<DayIndexState>({ status: 'loading', days: [] });
  const request = useRef<Promise<EditorDayIndexItem[]> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    request.current ??= fetchDayIndex();
    request.current.then(
      (days) => { if (!cancelled) setIndex({ status: 'ready', days }); },
      () => { if (!cancelled) setIndex({ status: 'error', days: [] }); },
    );
    return () => { cancelled = true; };
  }, [enabled, attempt]);
  return {
    ...index,
    retry: () => {
      request.current = null;
      setIndex({ status: 'loading', days: [] });
      setAttempt((value) => value + 1);
    },
  };
}

export function EditorDayNavigation({ date, onDateChange, index }: {
  date: string;
  onDateChange: (date: string) => void;
  index: ReturnType<typeof useEditorDayIndex>;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const calendarControl = useRef<HTMLDivElement>(null);
  const calendarButton = useRef<HTMLButtonElement>(null);
  const calendar = useRef<HTMLDivElement>(null);
  const dayButtons = useRef(new Map<string, HTMLButtonElement>());
  const focusDay = useRef(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const resultsList = useRef<HTMLUListElement>(null);
  const today = getRomeDateIso();
  const initialDate = isEditorNavigationDate(date) ? date : today;
  const [month, setMonth] = useState(initialDate.slice(0, 7));
  const [focusedDate, setFocusedDate] = useState(initialDate);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [dateDraft, setDateDraft] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeResult, setActiveResult] = useState(-1);
  const daysByDate = useMemo(() => new Map(index.days.map((day) => [day.data, day])), [index.days]);
  const results = useMemo(() => searchEditorDays(index.days, query), [index.days, query]);
  const showResults = searchOpen && Boolean(query.trim());
  const { offset, days } = editorMonthDays(month);
  const invalidDraft = dateDraft !== null && !isEditorNavigationDate(dateDraft);

  function closeCalendar(restoreFocus = false) {
    calendar.current?.hidePopover();
    if (restoreFocus) calendarButton.current?.focus();
  }

  function openCalendar() {
    if (calendarOpen) { closeCalendar(); return; }
    setSearchOpen(false);
    setDateDraft(null);
    dateInput.current?.setCustomValidity('');
    setMonth(initialDate.slice(0, 7));
    setFocusedDate(initialDate);
    focusDay.current = true;
    calendar.current?.showPopover();
    positionCalendar(calendar.current, calendarControl.current);
  }

  function selectDate(nextDate: string, fromCalendar = false) {
    setDateDraft(null);
    dateInput.current?.setCustomValidity('');
    onDateChange(nextDate);
    closeCalendar(fromCalendar);
    setQuery('');
    setSearchOpen(false);
    setActiveResult(-1);
  }

  useEffect(() => {
    if (calendarOpen && focusDay.current) {
      dayButtons.current.get(focusedDate)?.focus();
      focusDay.current = false;
    }
  }, [calendarOpen, focusedDate, month]);

  useLayoutEffect(() => {
    if (calendarOpen) positionCalendar(calendar.current, calendarControl.current);
  }, [calendarOpen, month, index.status]);

  useEffect(() => {
    if (!calendarOpen) return;
    let frame = 0;
    const reposition = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => positionCalendar(calendar.current, calendarControl.current));
    };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [calendarOpen]);

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setSearchOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  useEffect(() => {
    if (showResults && activeResult >= 0) {
      resultsList.current?.children[activeResult]?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeResult, showResults]);

  function changeMonth(amount: number) {
    const next = moveEditorMonth(`${month}-${focusedDate.slice(8)}`, amount);
    setMonth(next.slice(0, 7));
    setFocusedDate(next);
  }

  function handleDayKey(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    let next: string;
    const weekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
    switch (event.key) {
      case 'ArrowLeft': next = moveEditorDay(day, -1); break;
      case 'ArrowRight': next = moveEditorDay(day, 1); break;
      case 'ArrowUp': next = moveEditorDay(day, -7); break;
      case 'ArrowDown': next = moveEditorDay(day, 7); break;
      case 'Home': next = moveEditorDay(day, -weekday); break;
      case 'End': next = moveEditorDay(day, 6 - weekday); break;
      case 'PageUp': next = moveEditorMonth(day, -1); break;
      case 'PageDown': next = moveEditorMonth(day, 1); break;
      default: return;
    }
    event.preventDefault();
    focusDay.current = true;
    setFocusedDate(next);
    setMonth(next.slice(0, 7));
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      setSearchOpen(false);
      setQuery('');
      setActiveResult(-1);
    } else if (event.key === 'Enter') {
      // This navigation input must never submit the generation form.
      event.preventDefault();
      if (showResults && results.length) selectDate(results[Math.min(results.length - 1, Math.max(0, activeResult))].data);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setSearchOpen(true);
      if (results.length) setActiveResult((current) => event.key === 'ArrowDown'
        ? (current + 1) % results.length : (current <= 0 ? results.length - 1 : current - 1));
    }
  }

  return (
    <div className={styles.navigation} ref={root}>
      <div className={styles.field}>
        <label htmlFor={`${id}-date`}>Data</label>
        <div className={styles.dateControl} ref={calendarControl}>
          <input ref={dateInput} id={`${id}-date`} type="text" inputMode="numeric" autoComplete="off" spellCheck={false}
            value={dateDraft ?? date} placeholder="AAAA-MM-GG" maxLength={10} pattern="[0-9]{4}-[0-9]{2}-[0-9]{2}"
            aria-invalid={invalidDraft} aria-describedby={`${id}-date-help`}
            onChange={(event) => {
              const value = event.target.value;
              event.target.setCustomValidity(isEditorNavigationDate(value) ? '' : 'Inserisci una data valida: AAAA-MM-GG.');
              setDateDraft(value);
              if (isEditorNavigationDate(value)) { setDateDraft(null); onDateChange(value); }
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.preventDefault();
              if (event.key === 'Escape') { setDateDraft(null); event.currentTarget.setCustomValidity(''); }
              if (event.altKey && event.key === 'ArrowDown') { event.preventDefault(); openCalendar(); }
            }} />
          <button ref={calendarButton} type="button" className={styles.calendarTrigger}
            aria-label="Apri calendario" aria-haspopup="dialog" aria-expanded={calendarOpen} aria-controls={`${id}-calendar`}
            onClick={openCalendar}><CalendarDays size={18} aria-hidden="true" /></button>
        </div>
        <span id={`${id}-date-help`} className={styles.hint}>
          {invalidDraft ? 'Inserisci una data valida: AAAA-MM-GG.' : 'Puoi anche digitare la data: AAAA-MM-GG.'}
        </span>
        <div id={`${id}-calendar`} ref={calendar} popover="auto" role="dialog" aria-label="Scegli una data"
          className={styles.calendar}
          onToggle={(event) => setCalendarOpen(event.newState === 'open')}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeCalendar(true); }
          }}>
          <div className={styles.monthHeader}>
            <button type="button" aria-label="Mese precedente" disabled={month === '0001-01'} onClick={() => changeMonth(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
            <span aria-live="polite">{editorMonthLabel(month)}</span>
            <button type="button" aria-label="Mese successivo" disabled={month === '9999-12'} onClick={() => changeMonth(1)}><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
          <div className={styles.weekdays} aria-hidden="true">{['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((label, i) => <span key={i}>{label}</span>)}</div>
          <div className={styles.days} role="group" aria-label={editorMonthLabel(month)}>
            {Array.from({ length: offset }, (_, i) => <span key={`empty-${i}`} aria-hidden="true" />)}
            {days.map((day, i) => {
              const existing = daysByDate.get(day);
              const author = existing?.autore_giorno;
              const column = (offset + i) % 7;
              return (
                <div key={day} className={styles.dayCell} data-edge={column < 2 ? 'left' : column > 4 ? 'right' : undefined}>
                  <button type="button" className={styles.day} data-selected={day === date} data-today={day === today}
                    aria-label={`${editorDateLabel(day)} — ${author || (existing ? 'giornata presente, autore non indicato' : index.status === 'ready' ? 'giornata non creata' : 'indice giornate non disponibile')}`}
                    aria-pressed={day === date} aria-current={day === today ? 'date' : undefined}
                    tabIndex={day === focusedDate ? 0 : -1}
                    ref={(node) => { if (node) dayButtons.current.set(day, node); else dayButtons.current.delete(day); }}
                    onFocus={() => setFocusedDate(day)} onKeyDown={(event) => handleDayKey(event, day)} onClick={() => selectDate(day, true)}>
                    <span>{Number(day.slice(8))}</span>
                    {existing ? <span className={styles.copperDot} aria-hidden="true" /> : null}
                  </button>
                  {author ? <span role="tooltip" className={styles.tooltip}>{author}</span> : null}
                </div>
              );
            })}
          </div>
          <div className={styles.calendarFoot}>
            <span><i className={styles.legendDot} aria-hidden="true" /> Giornata presente</span>
            <button type="button" onClick={() => selectDate(today, true)}>Oggi</button>
          </div>
          {index.status === 'loading' ? <p className={styles.hint} role="status">Caricamento giornate…</p> : null}
          {index.status === 'error' ? <p className={styles.hint}>Indice non disponibile. Puoi comunque scegliere una data.</p> : null}
        </div>
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-search`}>Cerca autore</label>
        <div className={styles.searchControl}>
          <Search size={16} aria-hidden="true" />
          <input ref={searchInput} id={`${id}-search`} type="text" role="combobox" aria-autocomplete="list"
            aria-expanded={showResults} aria-controls={showResults ? `${id}-results` : undefined}
            aria-activedescendant={showResults && activeResult >= 0 && results[activeResult] ? `${id}-result-${activeResult}` : undefined}
            autoComplete="off" placeholder="Cerca una giornata per autore…" value={query}
            onFocus={() => { setSearchOpen(true); closeCalendar(); }}
            onBlur={(event) => { if (!event.currentTarget.parentElement?.contains(event.relatedTarget as Node)) setSearchOpen(false); }}
            onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); setActiveResult(-1); }} onKeyDown={handleSearchKey} />
          {showResults ? (
            <div className={styles.results}>
              <ul id={`${id}-results`} ref={resultsList} role="listbox" aria-label="Giornate per autore">
                {results.map((result, i) => <li role="presentation" key={result.data}>
                  <button id={`${id}-result-${i}`} type="button" role="option" tabIndex={-1} aria-selected={i === activeResult}
                    onPointerDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveResult(i)} onClick={() => { selectDate(result.data); searchInput.current?.focus(); }}>
                    <strong>{result.autore_giorno}</strong><span>{editorDateLabel(result.data)}</span>
                  </button>
                </li>)}
              </ul>
              {!results.length ? <p role="status">{index.status === 'loading' ? 'Caricamento giornate…' : index.status === 'error' ? 'Ricerca temporaneamente non disponibile.' : 'Nessuna giornata trovata.'}</p> : null}
            </div>
          ) : null}
        </div>
        <span className={styles.hint}>Naviga nelle giornate già presenti.</span>
      </div>
      {index.status === 'error' ? <p className={styles.indexError} role="status">Impossibile caricare le giornate. <button type="button" onClick={index.retry}>Riprova</button></p> : null}
    </div>
  );
}
