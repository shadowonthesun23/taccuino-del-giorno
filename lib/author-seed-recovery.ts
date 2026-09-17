export type AuthorSeedLike = { autore_giorno: string };

export type AuthorSeedRecoveryInfo = {
  rejectedAuthor: string;
};

export type AuthorSeedAttemptBudget = {
  remaining: number;
};

type AuthorSeedRecoveryOptions = {
  forcedAuthor: string;
  getRecoveryInfo: (error: unknown) => AuthorSeedRecoveryInfo | null;
  onRecoveryStarted?: (rejectedAuthor: string) => void;
  onRecoverySucceeded?: (author: string) => void;
};

export async function generateInitialAuthorSeedWithRecovery<T extends AuthorSeedLike>(
  initialSeed: () => Promise<T>,
  recoverySeed: (rejectedAuthor: string) => Promise<T>,
  options: AuthorSeedRecoveryOptions,
): Promise<T> {
  try {
    return await initialSeed();
  } catch (error) {
    const recoveryInfo = options.forcedAuthor ? null : options.getRecoveryInfo(error);
    if (!recoveryInfo?.rejectedAuthor.trim()) throw error;

    options.onRecoveryStarted?.(recoveryInfo.rejectedAuthor);
    const recoveredSeed = await recoverySeed(recoveryInfo.rejectedAuthor);
    options.onRecoverySucceeded?.(recoveredSeed.autore_giorno);
    return recoveredSeed;
  }
}

type TechnicalFallbackOptions = {
  budget: AuthorSeedAttemptBudget;
  isRetryableTechnicalError: (error: unknown) => boolean;
  onTechnicalError?: (error: unknown) => void;
  onFallbackSucceeded?: () => void;
};

export async function generateAuthorSeedWithTechnicalFallback<T>(
  primarySeed: () => Promise<T>,
  fallbackSeed: () => Promise<T>,
  options: TechnicalFallbackOptions,
): Promise<T> {
  if (options.budget.remaining <= 0) {
    throw new Error('Budget author seed esaurito.');
  }
  options.budget.remaining -= 1;

  try {
    return await primarySeed();
  } catch (error) {
    if (!options.isRetryableTechnicalError(error) || options.budget.remaining <= 0) {
      throw error;
    }
    options.onTechnicalError?.(error);
    options.budget.remaining -= 1;
    const result = await fallbackSeed();
    options.onFallbackSucceeded?.();
    return result;
  }
}
