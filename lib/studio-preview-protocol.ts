import type { SceneMode } from './scene-config';
import type { SceneObjectDraftPatch, SceneObjectId } from './scene-draft';
import type { SceneEditingTarget, SceneObjectAnchorInitialization } from './scene-draft-editor';
import type { SceneCollision, SceneGuideMode, SceneSafeArea } from './scene-safe-areas';
import type { StudioViewportPresetId } from './studio-viewport';
import { SCENE_PRESET_OVERRIDE_IDS, SCENE_RESPONSIVE_BREAKPOINT_IDS } from './scene-draft.ts';

export function isSceneEditingTarget(value: unknown): value is SceneEditingTarget {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return candidate.mode === 'base' || (
    candidate.mode === 'preset' && typeof candidate.presetId === 'string'
    && (SCENE_PRESET_OVERRIDE_IDS as readonly string[]).includes(candidate.presetId)
  ) || (
    candidate.mode === 'override' && typeof candidate.breakpointId === 'string'
    && (SCENE_RESPONSIVE_BREAKPOINT_IDS as readonly string[]).includes(candidate.breakpointId)
  );
}

export const STUDIO_PREVIEW_MESSAGE = 'day-atlas:studio-preview' as const;
export const STUDIO_TOGGLE_UI_MESSAGE = 'day-atlas:studio-toggle-ui' as const;
export const STUDIO_DRAFT_CHANGE_MESSAGE = 'day-atlas:studio-draft-change' as const;
export const STUDIO_SELECTION_CHANGE_MESSAGE = 'day-atlas:studio-selection-change' as const;
export const STUDIO_RETURN_TO_EDIT_MESSAGE = 'day-atlas:studio-return-to-edit' as const;
export const STUDIO_SCENE_SAFETY_MESSAGE = 'day-atlas:studio-scene-safety' as const;
export const STUDIO_UNDO_MESSAGE = 'day-atlas:studio-undo' as const;
export const STUDIO_REDO_MESSAGE = 'day-atlas:studio-redo' as const;

export type StudioPreviewMessage = {
  type: typeof STUDIO_PREVIEW_MESSAGE;
  mode: SceneMode;
  viewport: StudioViewportPresetId;
  sceneDraft?: unknown;
  selectedObjectId?: SceneObjectId;
  editingTarget?: SceneEditingTarget;
  guideMode?: SceneGuideMode;
  showEditor?: boolean;
  previewLabel?: string;
};

export type StudioDraftChangeMessage = {
  type: typeof STUDIO_DRAFT_CHANGE_MESSAGE;
  objectId: SceneObjectId;
  patch: SceneObjectDraftPatch;
  editingTarget: SceneEditingTarget;
  phase?: 'start' | 'move' | 'end' | 'commit';
  anchorInitialization?: SceneObjectAnchorInitialization;
};

export type StudioSceneSafetyMessage = {
  type: typeof STUDIO_SCENE_SAFETY_MESSAGE;
  safeAreas: SceneSafeArea[];
  collisions: SceneCollision[];
};

export function isSceneMode(value: unknown): value is SceneMode {
  return value === 'edit' || value === 'preview' || value === 'online';
}
