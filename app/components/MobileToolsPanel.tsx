'use client';

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Bookmark, CalendarDays, Check, ChevronLeft, ChevronRight, FileDown, Languages, Monitor, Moon, Sun, X } from 'lucide-react';
import type { LanguageCode } from '@/lib/types';
import type { ThemeMode } from '@/lib/browser-utils';
import { TICKET_DOWNLOAD_EVENT } from '@/lib/constants';
import { garamond } from '@/lib/fonts';

type ToolsSection = 'main' | 'lang' | 'theme' | 'export';

const COPY = {
  IT: { title: 'Strumenti', explore: 'Esplora', personalize: 'Personalizza', export: 'Esporta', language: 'Lingua', appearance: 'Aspetto', archive: 'Archivio', saved: 'Cose custodite', back: 'Indietro', close: 'Chiudi strumenti', ticket: 'Scarica il biglietto', front: 'Cartolina · fronte', rear: 'Cartolina · retro' },
  EN: { title: 'Tools', explore: 'Explore', personalize: 'Personalize', export: 'Export', language: 'Language', appearance: 'Appearance', archive: 'Archive', saved: 'Saved pages', back: 'Back', close: 'Close tools', ticket: 'Download ticket', front: 'Postcard · front', rear: 'Postcard · back' },
  FR: { title: 'Outils', explore: 'Explorer', personalize: 'Personnaliser', export: 'Exporter', language: 'Langue', appearance: 'Apparence', archive: 'Archives', saved: 'Pages sauvegardées', back: 'Retour', close: 'Fermer les outils', ticket: 'Télécharger le billet', front: 'Carte · recto', rear: 'Carte · verso' },
  DE: { title: 'Werkzeuge', explore: 'Entdecken', personalize: 'Anpassen', export: 'Exportieren', language: 'Sprache', appearance: 'Darstellung', archive: 'Archiv', saved: 'Gespeicherte Seiten', back: 'Zurück', close: 'Werkzeuge schließen', ticket: 'Ticket herunterladen', front: 'Postkarte · vorne', rear: 'Postkarte · hinten' },
  ES: { title: 'Herramientas', explore: 'Explorar', personalize: 'Personalizar', export: 'Exportar', language: 'Idioma', appearance: 'Aspecto', archive: 'Archivo', saved: 'Páginas guardadas', back: 'Atrás', close: 'Cerrar herramientas', ticket: 'Descargar billete', front: 'Postal · anverso', rear: 'Postal · reverso' },
  PT: { title: 'Ferramentas', explore: 'Explorar', personalize: 'Personalizar', export: 'Exportar', language: 'Idioma', appearance: 'Aparência', archive: 'Arquivo', saved: 'Páginas salvas', back: 'Voltar', close: 'Fechar ferramentas', ticket: 'Descarregar bilhete', front: 'Postal · frente', rear: 'Postal · verso' },
} as const;

const THEME_ICONS = { light: Sun, dark: Moon, system: Monitor };

export default function MobileToolsPanel({ open, handoff, language, theme, languages, themeLabels, systemDescription, translating,
  triggerRef, onClose, onArchive, onSaved, onLanguage, onTheme, showLanguage = true, showExport = true }: {
  open: boolean;
  handoff: boolean;
  language: LanguageCode;
  theme: ThemeMode;
  languages: { code: LanguageCode; name: string; flag: ReactNode }[];
  themeLabels: Record<ThemeMode, string>;
  systemDescription: string;
  translating: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  onArchive: () => void;
  onSaved: () => void;
  onLanguage: (language: LanguageCode) => void;
  onTheme: (theme: ThemeMode) => void;
  showLanguage?: boolean;
  showExport?: boolean;
}) {
  const [section, setSection] = useState<ToolsSection>('main');
  const overlayRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const returnSectionRef = useRef<ToolsSection>('main');
  const copy = COPY[language];

  // Reset on opening, synchronously before paint. Closing has no delayed state
  // mutation, so an interrupted close can always be reopened immediately.
  useLayoutEffect(() => {
    if (open && !wasOpenRef.current) {
      returnSectionRef.current = 'main';
      setSection('main');
    }
    wasOpenRef.current = open;
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    if (!panel) return;
    scrollRef.current?.scrollTo({ top: 0, behavior: 'instant' });
    const returning = section === 'main' && returnSectionRef.current !== 'main'
      ? panel.querySelector<HTMLButtonElement>(`[data-tools-section="${returnSectionRef.current}"]`) : null;
    const selected = section === 'main' ? null : panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]:not(:disabled)');
    (returning ?? selected ?? panel.querySelector<HTMLButtonElement>('.mobile-tools-close'))?.focus({ preventScroll: true });
  }, [open, section]);

  useLayoutEffect(() => {
    if (!open || !window.matchMedia('(max-width: 760px)').matches) return;
    const overlay = overlayRef.current;
    const panel = panelRef.current;
    if (!overlay || !panel) return;
    const body = document.body;
    const savedStyles = { position: body.style.position, top: body.style.top, left: body.style.left, width: body.style.width, overflow: body.style.overflow };
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    Object.assign(body.style, { position: 'fixed', top: `-${scrollY}px`, left: `-${scrollX}px`, width: '100%', overflow: 'hidden' });

    const viewport = window.visualViewport;
    const syncViewport = () => {
      overlay.style.top = `${viewport?.offsetTop ?? 0}px`;
      overlay.style.height = `${viewport?.height ?? window.innerHeight}px`;
    };
    syncViewport();
    viewport?.addEventListener('resize', syncViewport);
    viewport?.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);

    // Own only inert changes made here. Dedicated panels already manage their
    // own inert state, so handing off to Archive/Saved cannot re-disable them.
    const inertRoots = new Set<HTMLElement>();
    const muteBackground = () => {
      for (const child of Array.from(body.children)) {
        if (!(child instanceof HTMLElement) || child === overlay || child.contains(overlay)
          || child.contains(triggerRef.current) || child.matches('[data-home-panel], script, style, link') || child.inert) continue;
        child.inert = true;
        inertRoots.add(child);
      }
    };
    muteBackground();
    const observer = new MutationObserver(muteBackground);
    observer.observe(body, { childList: true });
    const focusable = () => Array.from(panel.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]'))
      .filter((element) => element.getClientRects().length > 0 && !element.closest('[inert]'));
    const keepFocus = (event: FocusEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target) && !triggerRef.current?.contains(event.target)) {
        (focusable()[0] ?? panel)?.focus({ preventScroll: true });
      }
    };
    const trapTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) { event.preventDefault(); panel.focus({ preventScroll: true }); return; }
      if (!panel.contains(document.activeElement)) {
        event.preventDefault(); (event.shiftKey ? last : first).focus({ preventScroll: true });
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus({ preventScroll: true });
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus({ preventScroll: true });
      }
    };
    document.addEventListener('focusin', keepFocus);
    document.addEventListener('keydown', trapTab);
    return () => {
      document.removeEventListener('focusin', keepFocus);
      document.removeEventListener('keydown', trapTab);
      observer.disconnect();
      for (const element of inertRoots) element.inert = false;
      viewport?.removeEventListener('resize', syncViewport);
      viewport?.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
      Object.assign(body.style, savedStyles);
      overlay.style.removeProperty('top');
      overlay.style.removeProperty('height');
      window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
    };
  }, [open, triggerRef]);

  const ThemeIcon = THEME_ICONS[theme];
  const selectedLanguage = languages.find((item) => item.code === language);
  const goBack = () => { returnSectionRef.current = section; setSection('main'); };
  const exportSurface = (face: 'ticket' | 'front' | 'back') => {
    // Existing downloads may open their own completion surface. Release this
    // modal and its scroll/focus ownership before handing off to those flows.
    onClose();
    if (face === 'ticket') window.dispatchEvent(new Event(TICKET_DOWNLOAD_EVENT));
    else window.dispatchEvent(new CustomEvent('taccuino:download-postcard', { detail: { face } }));
  };
  const sectionTitle = section === 'lang' ? copy.language : section === 'theme' ? copy.appearance : copy.export;

  return (
    <div ref={overlayRef} className={`mobile-tools-overlay ${open ? 'is-open' : ''} ${handoff ? 'is-handoff' : ''} ${garamond.className}`}
      aria-hidden={!open} inert={!open ? true : undefined} data-home-panel="tools" data-scene-safe="interactive">
      <div className="mobile-tools-backdrop" aria-hidden="true"
        onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} />
      <section ref={panelRef} id="mobile-tools-panel" className="mobile-tools-sheet home-control-popover" role="dialog"
        aria-modal="true" aria-labelledby="mobile-tools-title" tabIndex={-1}>
        <header className="mobile-tools-heading">
          <h2 id="mobile-tools-title">{copy.title}</h2>
          <button type="button" className="mobile-tools-close" aria-label={copy.close} onClick={onClose}><X aria-hidden="true" /></button>
        </header>
        <div ref={scrollRef} className="mobile-tools-scroll">
          {section === 'main' ? (
            <>
              <section className="mobile-tools-group" aria-labelledby="mobile-tools-explore">
                <h3 id="mobile-tools-explore">{copy.explore}</h3>
                <button type="button" className="mobile-tools-row" onClick={onArchive} aria-haspopup="dialog">
                  <CalendarDays aria-hidden="true" /><span>{copy.archive}</span><ChevronRight aria-hidden="true" />
                </button>
                <button type="button" className="mobile-tools-row" onClick={onSaved} aria-haspopup="dialog">
                  <Bookmark aria-hidden="true" /><span>{copy.saved}</span><ChevronRight aria-hidden="true" />
                </button>
              </section>
              <section className="mobile-tools-group" aria-labelledby="mobile-tools-personalize">
                <h3 id="mobile-tools-personalize">{copy.personalize}</h3>
                {showLanguage && <button type="button" className="mobile-tools-row" data-tools-section="lang" onClick={() => setSection('lang')}>
                  <Languages aria-hidden="true" /><span>{copy.language}<small>{selectedLanguage?.name ?? language}</small></span><ChevronRight aria-hidden="true" />
                </button>}
                <button type="button" className="mobile-tools-row" data-tools-section="theme" onClick={() => setSection('theme')}>
                  <ThemeIcon aria-hidden="true" /><span>{copy.appearance}<small>{themeLabels[theme]}</small></span><ChevronRight aria-hidden="true" />
                </button>
              </section>
              {showExport && <section className="mobile-tools-group" aria-labelledby="mobile-tools-export">
                <h3 id="mobile-tools-export">{copy.export}</h3>
                <button type="button" className="mobile-tools-row" data-tools-section="export" onClick={() => setSection('export')}>
                  <FileDown aria-hidden="true" /><span>{copy.export}</span><ChevronRight aria-hidden="true" />
                </button>
              </section>}
            </>
          ) : (
            <>
              <div className="mobile-tools-section-heading">
                <button type="button" className="mobile-tools-back" onClick={goBack}><ChevronLeft aria-hidden="true" /><span>{copy.back}</span></button>
                <h3>{sectionTitle}</h3>
              </div>
              {section === 'lang' ? (
                <div className="mobile-tools-options" role="group" aria-label={copy.language} aria-busy={translating}>
                  {languages.map((item) => (
                    <button key={item.code} type="button" className="mobile-tools-row" aria-pressed={language === item.code}
                      disabled={translating} onClick={() => onLanguage(item.code)}>
                      {item.flag}<span>{item.name}</span>{language === item.code ? <Check aria-hidden="true" /> : <span />}
                    </button>
                  ))}
                </div>
              ) : section === 'theme' ? (
                <div className="mobile-tools-theme-options" role="group" aria-label={copy.appearance}>
                  {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => {
                    const Icon = THEME_ICONS[mode];
                    return <button key={mode} type="button" className="home-panel-option" aria-pressed={theme === mode}
                      aria-label={mode === 'system' ? systemDescription : undefined} onClick={() => onTheme(mode)}>
                      <Icon aria-hidden="true" /><span>{themeLabels[mode]}</span>
                    </button>;
                  })}
                </div>
              ) : (
                <div className="mobile-tools-options">
                  <button type="button" className="mobile-tools-row" onClick={() => exportSurface('ticket')}>
                    <FileDown aria-hidden="true" /><span>{copy.ticket}</span>
                  </button>
                  <button type="button" className="mobile-tools-row" onClick={() => exportSurface('front')}>
                    <FileDown aria-hidden="true" /><span>{copy.front}</span>
                  </button>
                  <button type="button" className="mobile-tools-row" onClick={() => exportSurface('back')}>
                    <FileDown aria-hidden="true" /><span>{copy.rear}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
