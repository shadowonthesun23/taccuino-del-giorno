import { getRenderPalette } from '../../lib/share/background.server.ts';
import { createElement as h, type CSSProperties } from 'react';
import { formatShareDate } from '../../lib/share/metadata.ts';
import { getCanonicalBaseUrl } from '../../lib/public-urls.ts';
import { SHARE_FONTS, SHARE_SPACE, SHARE_TYPE } from '../../lib/share/tokens.ts';
import type { ShareFormat, ShareTheme } from '../../lib/share/types.ts';

// Visible ink bounds of the existing editorial seal (near-transparent scan dust excluded).
// A viewport removes the master PNG's padding without changing the logo or its 148px scale.
const sealInk = { left: 207, top: 226, width: 841, height: 822, masterSize: 1254 };

/** Compact paper-side branding for a full-height reveal; reusable by another share document. */
export function ShareRevealFooter(payload: { date: string; url: string }, width: number, theme: ShareTheme, seal: string, format: ShareFormat) {
  const sealWidth = SHARE_SPACE.sealSize * sealInk.width / sealInk.masterSize;
  const sealHeight = SHARE_SPACE.sealSize * sealInk.height / sealInk.masterSize;
  const palette = getRenderPalette(theme), brandWidth = width - sealWidth - 24;
  const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };
  const metadata: CSSProperties = { display: 'flex', fontFamily: SHARE_FONTS.mono,
    fontSize: SHARE_TYPE.metadata, lineHeight: SHARE_TYPE.metadataLineHeight,
    color: palette.muted, whiteSpace: 'pre-wrap', wordBreak: 'break-word' };
  return h('div', { 'data-share-box': 'footer', style: { ...column, width, gap: 22 } },
    h('div', { style: { width, height: 1, backgroundColor: palette.rule } }),
    h('div', { 'data-share-box': 'reveal-footer-lockup', style: { display: 'flex', width, gap: 24,
      justifyContent: 'flex-start', alignItems: 'center' } },
      h('div', { 'data-share-box': 'seal', style: { display: 'flex', width: sealWidth,
        height: sealHeight, flexShrink: 0 } },
      h('svg', { width: sealWidth, height: sealHeight,
        viewBox: `${sealInk.left} ${sealInk.top} ${sealInk.width} ${sealInk.height}` },
        h('image', { href: seal, width: sealInk.masterSize, height: sealInk.masterSize }))),
      h('div', { 'data-share-box': 'reveal-footer-brand', style: { ...column, width: brandWidth, gap: 2 } },
        h('div', { style: { display: 'flex', fontFamily: SHARE_FONTS.editorial, fontSize: 35,
          lineHeight: 1, letterSpacing: 3, color: palette.ink } }, 'DAY ATLAS'),
        h('div', { style: { display: 'flex', fontFamily: SHARE_FONTS.editorial, fontSize: 27,
          fontStyle: 'italic', lineHeight: 1.1, color: palette.ink } }, 'Il giorno da custodire'),
        h('div', { 'data-share-box': 'date', style: { ...metadata, width: brandWidth,
          fontSize: SHARE_TYPE.date[format], lineHeight: 1.15 } }, formatShareDate(payload.date))),
    ),
    h('div', { 'data-share-box': 'url', style: { ...metadata, width } }, getCanonicalBaseUrl()),
  );
}

/** Two rows of existing type and branding, with the same approved seal in a smaller viewport. */
export function ShareCompactFooter(payload: { date: string }, width: number, theme: ShareTheme, seal: string, format: ShareFormat) {
  const palette = getRenderPalette(theme);
  const sealSize = 112, sealWidth = sealSize * sealInk.width / sealInk.masterSize, sealHeight = sealSize * sealInk.height / sealInk.masterSize;
  const leftWidth = width - sealWidth - 24;
  const row: CSSProperties = { display: 'flex', width: leftWidth, alignItems: 'center', gap: 20 };
  const metadata: CSSProperties = { display: 'flex', fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata,
    lineHeight: 1.3, color: palette.muted, wordBreak: 'break-word' };
  return h('div', { 'data-share-box': 'footer', style: { display: 'flex', flexDirection: 'column', width, gap: 16 } },
    h('div', { style: { width, height: 1, backgroundColor: palette.rule } }),
    h('div', { style: { display: 'flex', width, alignItems: 'center', gap: 24 } },
      h('div', { style: { display: 'flex', flexDirection: 'column', width: leftWidth, gap: 10 } },
        h('div', { 'data-share-box': 'compact-brand-row', style: row },
          h('div', { style: { display: 'flex', fontFamily: SHARE_FONTS.editorial, fontSize: 35, lineHeight: 1.1, letterSpacing: 3, color: palette.ink, flexShrink: 0 } }, 'DAY ATLAS'),
          h('div', { style: { display: 'flex', fontFamily: SHARE_FONTS.editorial, fontSize: 27, fontStyle: 'italic', lineHeight: 1.3, color: palette.ink } }, 'Il giorno da custodire')),
        h('div', { 'data-share-box': 'compact-metadata-row', style: row },
          h('div', { 'data-share-box': 'date', style: { ...metadata, fontSize: SHARE_TYPE.date[format], flexShrink: 0 } }, formatShareDate(payload.date)),
          h('div', { 'data-share-box': 'url', style: metadata }, getCanonicalBaseUrl()))),
      h('svg', { 'data-share-box': 'seal', width: sealWidth, height: sealHeight,
        viewBox: `${sealInk.left} ${sealInk.top} ${sealInk.width} ${sealInk.height}` },
        h('image', { href: seal, width: sealInk.masterSize, height: sealInk.masterSize }))),
  );
}
