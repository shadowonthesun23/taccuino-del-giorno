'use client';

import { createPortal } from 'react-dom';
import type { LanguageCode } from '@/lib/types';
import { notebookNavItems } from '@/lib/constants';
import { getSectionLabel } from '@/lib/translation';
import { garamond } from '@/lib/fonts';

export default function NotebookQuickNav({
  isDark,
  lingua,
  hasTrace,
  hasApod,
  activeSection,
  readingComplete,
  isMounted,
  hidden = false,
}: {
  isDark: boolean;
  lingua: LanguageCode;
  hasTrace: boolean;
  hasApod: boolean;
  activeSection: string;
  readingComplete: boolean;
  isMounted: boolean;
  hidden?: boolean;
}) {
  const visibleItems = notebookNavItems.filter((item) => {
    if (item.id === 'traccia') return hasTrace;
    if (item.id === 'apod') return hasApod;
    return true;
  });

  const handleSectionClick = (event: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    const target = document.getElementById(id);
    if (!target) return;

    event.preventDefault();

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });

    window.history.replaceState(null, '', `#${id}`);
  };

  const navigation = (
    <nav
      aria-label={{ IT: 'Sezioni del taccuino', EN: 'Notebook sections', FR: 'Sections du carnet', DE: 'Notizbuchabschnitte', ES: 'Secciones del cuaderno', PT: 'Seções do caderno' }[lingua] || 'Notebook sections'}
      data-scene-safe="interactive"
      aria-hidden={hidden ? true : undefined}
      inert={hidden}
      className={`${garamond.className} notebook-quick-nav ${isDark ? 'is-dark' : ''} ${readingComplete ? 'is-read' : ''} ${hidden ? 'is-footer-hidden' : ''}`}
    >
      <span className="notebook-quick-nav-rail" aria-hidden="true">
        <span className="notebook-quick-nav-progress" />
      </span>
      {visibleItems.map(({ id, icon: Icon, labelIT, labelEN }) => {
        const label = getSectionLabel(id, lingua, labelIT, labelEN);
        return (
          <a
            key={id}
            href={`#${id}`}
            onClick={(event) => handleSectionClick(event, id)}
            aria-label={label}
            title={label}
            data-label={label}
            aria-current={activeSection === id ? 'true' : undefined}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden="true" />
          </a>
        );
      })}
    </nav>
  );

  return isMounted ? createPortal(navigation, document.body) : null;
}
