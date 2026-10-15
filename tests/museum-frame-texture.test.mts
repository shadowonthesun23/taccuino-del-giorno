import assert from 'node:assert/strict';
import test from 'node:test';
import { makePeriodicRail } from '../scripts/lib/museum-frame-texture.mjs';

for (const horizontal of [true, false]) {
  test(`a ${horizontal ? 'horizontal' : 'vertical'} rail wraps like neighboring source pixels without stretching its profile`, () => {
    const length = 64, thickness = 5, channels = 4, blendSize = 16;
    const width = horizontal ? length : thickness, height = horizontal ? thickness : length;
    const source = new Uint8Array(width * height * channels);
    const index = (along: number, across: number, stride: number) => (horizontal ? across * stride + along : along * thickness + across) * channels;
    for (let along = 0; along < length; along++) for (let across = 0; across < thickness; across++) {
      source.set([15 + along * 3 + across * 6, 12 + along * 2 + across * 5, 10 + along + across * 4, 255], index(along, across, length));
    }
    const output = makePeriodicRail({ data: source, width, height, channels, horizontal, blendSize });
    const period = length - blendSize;
    assert.equal(horizontal ? output.width : output.height, period);
    assert.equal(horizontal ? output.height : output.width, thickness);
    for (let across = 0; across < thickness; across++) {
      const last = index(period - 1, across, period), first = index(0, across, period);
      for (let channel = 0; channel < 3; channel++) {
        assert.ok(Math.abs(output.data[first + channel] - output.data[last + channel]) <= 3,
          'the original large tail/head jump becomes an ordinary neighboring-pixel transition');
      }
      for (let along = blendSize; along < period; along++) {
        const original = index(along, across, length), prepared = index(along, across, period);
        assert.deepEqual(output.data.subarray(prepared, prepared + channels), source.subarray(original, original + channels),
          'the native photographic profile and texture remain untouched outside the overlap');
      }
    }
    for (let pixel = 3; pixel < output.data.length; pixel += channels) assert.equal(output.data[pixel], 255);
  });
}

test('invalid overlaps fail before a rail can be prepared', () => {
  const rail = { data: new Uint8Array(60), width: 10, height: 2, channels: 3 as const, horizontal: true };
  for (const blendSize of [0, 1, 5, 7, 2.5]) assert.throws(() => makePeriodicRail({ ...rail, blendSize }), /Invalid periodic rail/u);
});
