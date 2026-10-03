import { renderOpenGraphImage } from '@/app/opengraph-image-shared';
import { t } from '@/lib/translation';

export const alt = `${t('dayTitle', 'FR')}: ${t('dayHeroSubtitle', 'FR')}`;

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = 'image/png';

export default function OpenGraphImage() {
  return renderOpenGraphImage('FR');
}
