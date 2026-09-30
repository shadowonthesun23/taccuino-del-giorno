import type { SceneObjectDraft } from '../../lib/scene-draft.ts';

// Published geometry supplied by the user; independent of asset identity.
export const positionedSceneObject: SceneObjectDraft = {
  id: 'positioned-upload', name: 'Positioned upload', rendererType: 'image',
  asset: { source: 'bundled', path: '/images/test-object.png' },
  anchorX: 'right', anchorY: 'bottom', zIndex: 4, visible: true, locked: false, availability: 'permanent',
  offsetX: -870.0015163475628, offsetY: -405.00189543445344, scale: 1, rotation: 0,
  responsiveOverrides: {},
  presetOverrides: {
    '1440x900': { offsetX: -45.209524160062756, offsetY: -134.7581820555472, scale: 0.889629182341965, rotation: 5.660059240758367 },
    '1536x864': { offsetX: -85.00981712881276, offsetY: -157.65021086414094, scale: 0.889629182341965, rotation: 5.660059240758367 },
    '1680x1050': { offsetX: -117.11540794912526, offsetY: -186.58807707507844, scale: 1.0652953585830507, rotation: 5.660059240758367 },
    '1920x1080': { offsetX: -182.21587181631276, offsetY: -216.07525969226594, scale: 1.1732785760721574, rotation: 5.660059240758367 },
  },
};
