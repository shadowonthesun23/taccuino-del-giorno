export type PhotoInk = 'light' | 'dark';
type Rect = { x: number; y: number; width: number; height: number };

const linear = (channel: number) => {
  const value = channel / 255;
  return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
};

// Captions reserve dark ink for reliably pale regions, not a high average.
// Mid-grey and mixed portraits keep light ink and the approved soft scrim.
// Labels retain their existing choice: they have no darkening scrim.
export function getPhotoInk(pixels: ArrayLike<number>, zone: 'top' | 'bottom' = 'bottom'): PhotoInk {
  let pale = 0;
  let totalLuminance = 0;
  let weight = 0;
  for (let pixel = 0; pixel + 3 < pixels.length; pixel += 4) {
    const alpha = pixels[pixel + 3] / 255;
    const luminance = .2126 * linear(pixels[pixel]) + .7152 * linear(pixels[pixel + 1]) + .0722 * linear(pixels[pixel + 2]);
    totalLuminance += luminance * alpha;
    if (luminance >= .6) pale += alpha;
    weight += alpha;
  }
  if (!weight) return 'light';
  return (zone === 'top' ? totalLuminance / weight >= .22 : pale / weight >= .9) ? 'dark' : 'light';
}

// Reproduce object-fit and the *displayed* crop, including editorial transforms
// already reflected in the image rectangle. No second image is fetched.
export function getPhotoDrawRect(image: Rect, natural: { width: number; height: number }, position: string): Rect {
  const [horizontal = '50%', vertical = '50%'] = position.split(/\s+/u);
  const fraction = (value: string) => value.endsWith('%') ? parseFloat(value) / 100
    : value === 'left' || value === 'top' ? 0 : value === 'right' || value === 'bottom' ? 1 : .5;
  const scale = Math.max(image.width / natural.width, image.height / natural.height);
  const width = natural.width * scale;
  const height = natural.height * scale;
  return { x: image.x + (image.width - width) * fraction(horizontal),
    y: image.y + (image.height - height) * fraction(vertical), width, height };
}
