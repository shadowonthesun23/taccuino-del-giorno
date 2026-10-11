import { getOpenGraphImageMetadata, renderOpenGraphImage } from '@/app/opengraph-image-shared';
import { t } from '@/lib/translation';

export const alt = `${t('dayTitle', 'PT')}: ${t('dayHeroSubtitle', 'PT')}`;

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = 'image/png';

export function generateImageMetadata() {
  return getOpenGraphImageMetadata('PT');
}

export default function OpenGraphImage() {
  return renderOpenGraphImage('PT');
}
