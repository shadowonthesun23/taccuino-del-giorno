import Image from 'next/image';
import { notFound } from 'next/navigation';
import { garamond, janeAust } from '@/lib/fonts';
import { DEV_POEM, isSharePreviewEnabled } from '@/lib/share/dev-fixture';
import { formatSharePage } from '@/lib/share/poem';
import { renderPoemShare } from '@/lib/share/render.server';
import type { ShareRenderOptions } from '@/lib/share/types';
import styles from '@/components/share/SharePreview.module.css';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Day Atlas · Share preview locale',
  robots: { index: false, follow: false },
};

const variants: ShareRenderOptions[] = [
  { format: 'post', theme: 'light' }, { format: 'post', theme: 'dark' },
  { format: 'story', theme: 'light' }, { format: 'story', theme: 'dark' },
];

export default async function ShareDevelopmentPreview() {
  if (!isSharePreviewEnabled()) notFound();
  const renders = await Promise.all(variants.map((options) => renderPoemShare(DEV_POEM, options)));
  return (
    <main className={`${styles.root} ${garamond.className}`}>
      <header className={styles.header}>
        <span className={`${styles.eyebrow} font-mono`}>Day Atlas · Laboratorio locale</span>
        <h1 className={janeAust.className}>Una poesia da custodire</h1>
        <p>Rabindranath Tagore · Gitanjali, 36. Testo editoriale del 5 ottobre 2026, conservato integralmente.</p>
        <p>Ogni anteprima è il PNG finale: Post 1080×1350 e Story 1080×1920, ciascuno in Light e Dark. Il tema del sito non cambia le immagini.</p>
        <p>Jane Austen e IM Fell dai file esistenti; metadati in {renders[0].monoDescription}. Nessun font aggiunto.</p>
      </header>
      <label className={`${styles.safeAreaControl} font-mono`}>
        <input type="checkbox" className={styles.safeAreaToggle} defaultChecked />
        Mostra area sicura Story · 250 px sopra e sotto, 72 px ai lati · guide escluse dai PNG
      </label>
      <div className={styles.grid}>
        {renders.map(({ layout, pages }) => (
          <section key={`${layout.format}-${layout.theme}`} className={styles.group}>
            <h2>{layout.format === 'post' ? 'Post' : 'Story'} · {layout.theme === 'light' ? 'Light' : 'Dark'}</h2>
            {pages.map(({ page, png }) => {
              const src = `data:image/png;base64,${png.toString('base64')}`;
              return (
                <figure key={page.index} className={styles.figure}>
                  <div className={styles.imageFrame}>
                    <Image
                      src={src} width={layout.width} height={layout.height} unoptimized
                      alt={`Gitanjali, 36 · ${layout.format} ${layout.theme} · pagina ${page.index} di ${page.total}`}
                    />
                    {layout.format === 'story' && (
                      <div
                        aria-hidden="true" data-share-safe-area="story" className={styles.safeAreaOverlay}
                        style={{
                          top: `${layout.safeArea.top / layout.height * 100}%`,
                          bottom: `${layout.safeArea.bottom / layout.height * 100}%`,
                          left: `${layout.safeArea.left / layout.width * 100}%`,
                          right: `${layout.safeArea.right / layout.width * 100}%`,
                        }}
                      />
                    )}
                  </div>
                  <figcaption className={`${styles.caption} font-mono`}>
                    <span>{formatSharePage(page.index, page.total)} · {layout.width}×{layout.height}</span>
                    <a href={src} download={`day-atlas-poem-2026-10-05-${layout.format}-${layout.theme}-${String(page.index).padStart(2, '0')}.png`}>Scarica PNG di prova</a>
                  </figcaption>
                </figure>
              );
            })}
          </section>
        ))}
      </div>
    </main>
  );
}
