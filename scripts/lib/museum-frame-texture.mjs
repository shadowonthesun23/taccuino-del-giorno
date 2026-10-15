const linear = Array.from({ length: 256 }, (_, value) => {
  const srgb = value / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
});
const toSrgb = value => Math.round(255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055));

/**
 * Join a plain rail's tail to its head through an overlapping photograph section.
 * The resulting wrap and both overlap ends follow original adjacent pixels.
 * No pixel coordinates are scaled, mirrored or stretched. Only the quiet overlap
 * is blended in linear light, with zero first/second weight derivatives at its ends.
 *
 * @param {{ data: Uint8Array, width: number, height: number, channels: 3 | 4, horizontal: boolean, blendSize: number }} input
 */
export function makePeriodicRail({ data, width, height, channels, horizontal, blendSize }) {
  const length = horizontal ? width : height;
  const thickness = horizontal ? height : width;
  if (![width, height].every(value => Number.isInteger(value) && value > 0)
    || ![3, 4].includes(channels) || data.length !== width * height * channels
    || !Number.isInteger(blendSize) || blendSize < 2 || blendSize * 2 >= length) {
    throw new Error('Invalid periodic rail dimensions or overlap.');
  }
  const period = length - blendSize;
  const outputWidth = horizontal ? period : width;
  const outputHeight = horizontal ? height : period;
  const output = new Uint8Array(outputWidth * outputHeight * channels);
  const sourceIndex = (along, across) => (horizontal ? across * width + along : along * width + across) * channels;
  for (let along = 0; along < period; along++) {
    const t = along / (blendSize - 1);
    const weight = along < blendSize ? t * t * t * (t * (t * 6 - 15) + 10) : 1;
    for (let across = 0; across < thickness; across++) {
      const target = (horizontal ? across * period + along : along * width + across) * channels;
      const head = sourceIndex(along, across);
      if (along >= blendSize) {
        output.set(data.subarray(head, head + channels), target);
        continue;
      }
      const tail = sourceIndex(period + along, across);
      for (let channel = 0; channel < channels; channel++) {
        if (channel === 3) {
          output[target + channel] = Math.round(data[tail + channel] * (1 - weight) + data[head + channel] * weight);
        } else {
          output[target + channel] = toSrgb(linear[data[tail + channel]] * (1 - weight) + linear[data[head + channel]] * weight);
        }
      }
    }
  }
  return { data: output, width: outputWidth, height: outputHeight, channels };
}
