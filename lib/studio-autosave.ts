import type { SceneDraft } from './scene-draft.ts';

/** One writer per Studio instance. Pending updates coalesce to the latest scene.
 * Failures retain the latest snapshot without starting an automatic retry loop.
 */
export function createStudioAutosave(
  send: (draft: SceneDraft) => Promise<void>,
  onSaved: (draft: SceneDraft) => void,
  onError: () => void,
) {
  let pending: SceneDraft | null = null;
  let inFlight: Promise<void> | null = null;
  let savedJson: string | null = null;
  let stopped = false;

  async function drain() {
    while (pending && !stopped) {
      const snapshot = pending;
      pending = null;
      try {
        await send(snapshot);
      } catch {
        pending ??= snapshot;
        if (!stopped) onError();
        return false;
      }
      savedJson = JSON.stringify(snapshot);
      if (pending && JSON.stringify(pending) === savedJson) pending = null;
      if (!stopped) onSaved(snapshot);
    }
    return true;
  }

  function flush() {
    if (stopped || inFlight || !pending) return inFlight ?? Promise.resolve();
    // Set the lock before send can be called/reenter the queue.
    inFlight = Promise.resolve().then(drain).then(async (success) => {
      inFlight = null;
      // An edit may arrive between drain's completion and this microtask.
      if (success && pending && !stopped) await flush();
    }, (error) => { inFlight = null; throw error; });
    return inFlight;
  }

  return {
    enqueue(draft: SceneDraft) {
      if (stopped) return;
      pending = !inFlight && JSON.stringify(draft) === savedJson ? null : structuredClone(draft);
    },
    flush,
    get busy() { return inFlight !== null; },
    get pending() { return pending ? structuredClone(pending) : null; },
    stop() { stopped = true; pending = null; },
  };
}
