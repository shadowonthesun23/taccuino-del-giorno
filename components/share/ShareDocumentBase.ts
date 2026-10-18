import { getRenderPalette } from '../../lib/share/background.server.ts';
import { createElement as h, type CSSProperties, type ReactNode } from 'react';
import { SHARE_FONTS } from '../../lib/share/tokens.ts';
import type { ShareLayoutFrame } from '../../lib/share/types.ts';

const column: CSSProperties = { display: 'flex', flexDirection: 'column', flexShrink: 0 };

/** Shared canvas and measured positions. Each document supplies its own header/body. */
export function ShareDocumentBase(layout: ShareLayoutFrame, header: ReactNode, content: ReactNode[], footer: ReactNode) {
  return h('div', { 'data-share-box': 'page', style: {
    display: 'flex', position: 'relative', width: layout.width, height: layout.height,
    // The paper texture is composed below this transparent document by Sharp.
    color: getRenderPalette(layout.theme).ink,
    fontFamily: SHARE_FONTS.editorial, fontWeight: 400,
  } },
  h('div', { style: { ...column, position: 'absolute', left: layout.inset, top: layout.safeArea.top } }, header),
  h('div', { 'data-share-box': 'content', style: {
    ...column, position: 'absolute', left: layout.inset, top: layout.bodyTop, width: layout.contentWidth,
  } }, ...content),
  h('div', { style: { ...column, position: 'absolute', left: layout.inset, top: layout.footerTop } }, footer),
  );
}
