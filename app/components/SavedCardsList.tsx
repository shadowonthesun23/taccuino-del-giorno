'use client';

import { X } from 'lucide-react';
import { formatDataItaliana } from '@/lib/date-utils';
import type { LanguageCode, SavedCardItem } from '@/lib/types';

export default function SavedCardsList({ items, language, onOpen, onRemove }: {
  items: SavedCardItem[]; language: LanguageCode; onOpen: (item: SavedCardItem) => void; onRemove: (id: string) => void;
}) {
  return (
<ol className="saved-cards-list">
          {items.map((item) => (
            <li key={item.id}>
              <button type="button" className="saved-card-open" onClick={() => onOpen(item)}>
                <span className="saved-card-date">{formatDataItaliana(item.date)}</span>
                <strong>{item.title}</strong>
                <span className="saved-card-excerpt">{item.excerpt}</span>
                {item.source ? <em>{item.source}</em> : null}
              </button>
              <button
                type="button"
                className="saved-card-remove"
                onClick={() => onRemove(item.id)}
                aria-label={`${{ IT: 'Rimuovi', EN: 'Remove', FR: 'Supprimer', DE: 'Entfernen', ES: 'Eliminar', PT: 'Remover' }[language] || 'Remove'} ${item.title}`}
                title={{ IT: 'Rimuovi', EN: 'Remove', FR: 'Supprimer', DE: 'Entfernen', ES: 'Eliminar', PT: 'Remover' }[language] || 'Remove'}
              >
                <X aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
  );
}
