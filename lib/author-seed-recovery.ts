export type AuthorSeedLike = { autore_giorno: string };

export type AuthorSeedRecoveryInfo = {
  rejectedAuthor: string;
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
