import Image from 'next/image';
import { formatSharePage } from '@/lib/share/metadata';
import type { ShareImageFormat, ShareLayoutFrame, SharePageBase } from '@/lib/share/types';
import styles from './SharePreview.module.css';

/** One selected renderer result; every generated page remains visible and downloadable. */
export function SharePreviewPages({ layout, pages, title, filename, imageFormat = 'jpeg' }: {
  layout: ShareLayoutFrame;
  pages: { page: SharePageBase; image: Buffer }[];
  title: string;
  filename: string;
  imageFormat?: ShareImageFormat;
}) {
  const mimeType = imageFormat === 'png' ? 'image/png' : 'image/jpeg';
  const extension = imageFormat === 'png' ? 'png' : 'jpg';
  return (
    <div className={styles.pages}>
      {pages.map(({ page, image }) => {
        const src = `data:${mimeType};base64,${image.toString('base64')}`;
        const pageNumber = formatSharePage(page.index, page.total);
        return (
          <figure key={page.index} className={styles.figure} data-preview-page={page.index}>
            <div className={styles.imageFrame}>
              <Image src={src} width={layout.width} height={layout.height} unoptimized
                alt={`${title} · ${layout.format === 'post' ? 'Post' : 'Story'} ${layout.theme === 'light' ? 'Light' : 'Dark'} · pagina ${page.index} di ${page.total}`} />
              {layout.format === 'story' && (
                <div aria-hidden="true" data-share-safe-area="story" className={styles.safeAreaOverlay}
                  style={{
                    top: `${layout.safeArea.top / layout.height * 100}%`,
                    bottom: `${layout.safeArea.bottom / layout.height * 100}%`,
                    left: `${layout.safeArea.left / layout.width * 100}%`,
                    right: `${layout.safeArea.right / layout.width * 100}%`,
                  }} />
              )}
            </div>
            <figcaption className={`${styles.caption} font-mono`}>
              <span>{pageNumber && `${pageNumber} · `}{layout.width}×{layout.height}</span>
              <a href={src} download={`${filename}-${layout.format}-${layout.theme}-${String(page.index).padStart(2, '0')}.${extension}`}>Scarica {imageFormat.toUpperCase()}</a>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}
