import { getOpenGraphImageMetadata, renderOpenGraphImage } from '@/app/opengraph-image-shared';
import { t } from '@/lib/translation';

export const alt = `${t('dayTitle', 'EN')}: ${t('dayHeroSubtitle', 'EN')}`;

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = 'image/png';

export function generateImageMetadata() {
  return getOpenGraphImageMetadata('EN');
}

export default function OpenGraphImage() {
  return renderOpenGraphImage('EN');
}
