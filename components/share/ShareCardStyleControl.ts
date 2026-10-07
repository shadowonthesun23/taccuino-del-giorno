import { createElement as h } from 'react';
import type { LanguageCode } from '../../lib/types.ts';
import { t } from '../../lib/translation.ts';
import type { ShareCardStyle } from '../../lib/share/types.ts';

const labels = { base: 'shareStyleBase', classic: 'shareStyleClassic', material: 'shareStyleMaterial' } as const;

export function ShareCardStyleControl({ availableStyles, selected, onChange, lingua, className }: {
  availableStyles: ShareCardStyle[];
  selected: ShareCardStyle;
  onChange: (style: ShareCardStyle) => void;
  lingua: LanguageCode;
  className: string;
}) {
  if (availableStyles.length < 2) return null;
  return h('div', { className, role: 'group', 'aria-label': t('shareCardStyle', lingua) },
    ...availableStyles.map(style => h('button', {
      key: style, type: 'button', 'aria-pressed': selected === style, onClick: () => onChange(style),
    }, t(labels[style], lingua))));
}
