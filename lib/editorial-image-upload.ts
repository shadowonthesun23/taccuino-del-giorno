import { normalizeEditorialMediaValue } from './editorial-media.ts';

export const POET_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** The existing Media compression pipeline, also used for the independent poet portrait. */
export function readEditorialImageFile(file: File, allowedTypes?: readonly string[], options: {
  preserveTransparency?: boolean; maxDimension?: number; maxDataUrlLength?: number;
} = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/') || (allowedTypes && !allowedTypes.includes(file.type))) {
      reject(new Error(allowedTypes ? 'Scegli un’immagine JPG, PNG o WebP.' : 'Scegli un file immagine.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Impossibile leggere il file immagine.'));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error('Impossibile preparare l’anteprima dell’immagine.'));
      image.onload = () => {
        try {
          if (!image.naturalWidth || !image.naturalHeight) throw new Error('Immagine non valida.');
          const scale = Math.min(1, (options.maxDimension ?? 1400) / Math.max(image.naturalWidth, image.naturalHeight));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const context = canvas.getContext('2d');
          if (!context) throw new Error('Il browser non permette di preparare questa immagine.');
          if (!options.preserveTransparency) {
            context.fillStyle = '#f8f6f0';
            context.fillRect(0, 0, canvas.width, canvas.height);
          }
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          const dataUrl = options.preserveTransparency ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.78);
          if (!normalizeEditorialMediaValue(dataUrl) || dataUrl.length > (options.maxDataUrlLength ?? 700_000)) throw new Error('L’immagine è troppo grande. Scegline una più leggera.');
          resolve(dataUrl);
        } catch (error) { reject(error); }
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
