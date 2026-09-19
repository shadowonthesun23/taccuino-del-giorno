export const GENERATION_MODES = ['automatic', 'manual'] as const;

export type GenerationMode = typeof GENERATION_MODES[number];
export type GenerationRequestKind = 'cron' | 'editor';

export type GenerationGuardResult =
  | { action: 'proceed' }
  | { action: 'skip'; reason: 'automation-disabled' | 'manual-day'; message: string }
  | { action: 'conflict'; reason: 'manual-day'; message: string };

type GenerationGuardReaders = {
  readAutomationEnabled: () => Promise<boolean>;
  readGenerationMode: () => Promise<GenerationMode>;
};

export function isGenerationMode(value: unknown): value is GenerationMode {
  return value === 'automatic' || value === 'manual';
}

export function isExplicitGenerationAutomationEnabled(value: unknown): boolean {
  return value !== false;
}

export function generationAutomationSettingsWrite(enabled: boolean) {
  return { id: 'global', generation_automation_enabled: enabled };
}

export function generationModeWrite(mode: GenerationMode) {
  return { generation_mode: mode };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isGenerationAutomationPayload(
  value: unknown,
): value is { action: 'automation'; enabled: boolean } {
  return isRecord(value)
    && Object.keys(value).length === 2
    && value.action === 'automation'
    && typeof value.enabled === 'boolean';
}

export function isGenerationModePayload(
  value: unknown,
): value is { action: 'day-mode'; data: string; mode: GenerationMode } {
  return isRecord(value)
    && Object.keys(value).length === 3
    && value.action === 'day-mode'
    && typeof value.data === 'string'
    && isGenerationMode(value.mode);
}

export async function evaluateGenerationGuard(
  requestKind: GenerationRequestKind,
  dataIso: string,
  readers: GenerationGuardReaders,
): Promise<GenerationGuardResult> {
  if (requestKind === 'cron') {
    const automationEnabled = await readers.readAutomationEnabled();
    if (!automationEnabled) {
      return {
        action: 'skip',
        reason: 'automation-disabled',
        message: `Generazione automatica disattivata; cron ignorato per ${dataIso}.`,
      };
    }
  }

  const generationMode = await readers.readGenerationMode();
  if (generationMode !== 'manual') return { action: 'proceed' };

  if (requestKind === 'cron') {
    return {
      action: 'skip',
      reason: 'manual-day',
      message: `Giornata ${dataIso} in modalità manuale; cron ignorato.`,
    };
  }

  return {
    action: 'conflict',
    reason: 'manual-day',
    message: 'Giornata manuale protetta. Rendila nuovamente automatica prima di rigenerarla.',
  };
}
