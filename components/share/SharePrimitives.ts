import { getRenderPalette } from '../../lib/share/background.server.ts';
import { createElement as h, type CSSProperties } from 'react';
import { formatShareDate } from '../../lib/share/metadata.ts';
import { getCanonicalBaseUrl } from '../../lib/public-urls.ts';
import { SHARE_FONTS, SHARE_SPACE, SHARE_TYPE } from '../../lib/share/tokens.ts';
import type { ShareEditorialPayload, ShareFormat, ShareTheme } from '../../lib/share/types.ts';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };

export function ShareDocumentFooter(payload: Pick<ShareEditorialPayload, 'source' | 'date' | 'url'> & { hideFooterDate?: boolean }, width: number, theme: ShareTheme, sealDataUrl: string, format: ShareFormat) {
  const palette = getRenderPalette(theme);
  const metadata: CSSProperties = {
    display: 'flex', fontFamily: SHARE_FONTS.mono, fontSize: SHARE_TYPE.metadata,
    lineHeight: SHARE_TYPE.metadataLineHeight, color: palette.muted, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
  };
  const leftWidth = width - SHARE_SPACE.sealSize - 32;
  return h('div', { 'data-share-box': 'footer', style: { ...column, width, gap: 22 } },
    payload.source ? h('div', { 'data-share-box': 'source', style: { ...metadata, width } }, payload.source) : null,
    h('div', { style: { width, height: 1, backgroundColor: palette.rule } }),
    h('div', { style: { display: 'flex', width, gap: 32, alignItems: 'flex-end' } },
      h('div', { style: { ...column, width: leftWidth, gap: 10 } },
        h('div', { style: {
          display: 'flex', fontFamily: SHARE_FONTS.editorial, fontSize: 35, lineHeight: 1.1,
          letterSpacing: 3, color: palette.ink,
        } }, 'DAY ATLAS'),
        h('div', { style: {
          display: 'flex', fontFamily: SHARE_FONTS.editorial, fontSize: 27,
          fontStyle: 'italic', lineHeight: 1.3, color: palette.ink,
        } }, 'Il giorno da custodire'),
        !payload.hideFooterDate ? h('div', { 'data-share-box': 'date', style: {
          ...metadata, width: leftWidth, marginTop: 8, fontSize: SHARE_TYPE.date[format],
          // Keep the existing measured row height: only the date glyphs grow.
          lineHeight: `${SHARE_TYPE.metadata * SHARE_TYPE.metadataLineHeight}px`,
        } }, formatShareDate(payload.date)) : null,
        h('div', { 'data-share-box': 'url', style: { ...metadata, width: leftWidth } }, getCanonicalBaseUrl()),
      ),
      h('div', { 'data-share-box': 'seal', style: {
        display: 'flex', width: SHARE_SPACE.sealSize, height: SHARE_SPACE.sealSize, flexShrink: 0,
      } }, h('img', {
        src: sealDataUrl, width: SHARE_SPACE.sealSize, height: SHARE_SPACE.sealSize,
        style: { width: SHARE_SPACE.sealSize, height: SHARE_SPACE.sealSize },
      })),
    ),
  );
}
