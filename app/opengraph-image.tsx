import { getOpenGraphImageMetadata, renderOpenGraphImage } from '@/app/opengraph-image-shared';
import { t } from '@/lib/translation';

export const alt = `${t('dayTitle', 'IT')}: ${t('dayHeroSubtitle', 'IT')}`;

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = 'image/png';

export function generateImageMetadata() {
  return getOpenGraphImageMetadata('IT');
}

export default function OpenGraphImage() {
  return renderOpenGraphImage('IT');
}
