/**
 * Snapshot-based undo/redo for in-place document models.
 *
 * The editor mutates a `UdfDocument` in place and re-renders from a revision
 * counter. This helper records deep snapshots before mutations so undo/redo can
 * restore a previous document without changing the editor's mutation style.
 */

export interface HistoryOptions {
  /** Maximum number of undo snapshots retained. Defaults to 100. */
  limit?: number;
  /** Window in milliseconds within which repeated coalesced edits collapse. */
  coalesceWindowMs?: number;
}

export interface HistoryCheckpointOptions {
  /**
   * Consecutive checkpoints sharing a key inside the coalescing window are
   * treated as one edit (for example, keystrokes in the same paragraph).
   */
  coalesceKey?: string;
  /** Injectable clock, in milliseconds. Defaults to Date.now(). */
  now?: number;
}

export interface EditorHistory<T> {
  canUndo(): boolean;
  canRedo(): boolean;
  /** Records `current` as an undo snapshot unless it is coalesced away. */
  checkpoint(current: T, options?: HistoryCheckpointOptions): void;
  /** Returns the previous snapshot and moves `current` onto the redo stack. */
  undo(current: T): T | undefined;
  /** Returns the next snapshot and moves `current` onto the undo stack. */
  redo(current: T): T | undefined;
  /** Clears both stacks and any coalescing state. */
  reset(): void;
  undoDepth(): number;
  redoDepth(): number;
}

function clone<T>(value: T): T {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createEditorHistory<T>(options: HistoryOptions = {}): EditorHistory<T> {
  const limit = Math.max(1, options.limit ?? 100);
  const coalesceWindowMs = Math.max(0, options.coalesceWindowMs ?? 800);

  let past: T[] = [];
  let future: T[] = [];
  let lastCoalesceKey: string | undefined;
  let lastCheckpointAt = Number.NEGATIVE_INFINITY;

  function trim(): void {
    while (past.length > limit) past.shift();
  }

  function breakCoalescing(): void {
    lastCoalesceKey = undefined;
    lastCheckpointAt = Number.NEGATIVE_INFINITY;
  }

  return {
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    undoDepth: () => past.length,
    redoDepth: () => future.length,

    checkpoint(current, checkpointOptions = {}) {
      const now = checkpointOptions.now ?? Date.now();
      const key = checkpointOptions.coalesceKey;
      if (
        key !== undefined &&
        key === lastCoalesceKey &&
        now - lastCheckpointAt <= coalesceWindowMs
      ) {
        lastCheckpointAt = now;
        return;
      }

      past.push(clone(current));
      trim();
      future = [];
      lastCoalesceKey = key;
      lastCheckpointAt = now;
    },

    undo(current) {
      if (past.length === 0) return undefined;
      future.push(clone(current));
      const previous = past.pop()!;
      breakCoalescing();
      return previous;
    },

    redo(current) {
      if (future.length === 0) return undefined;
      past.push(clone(current));
      trim();
      const next = future.pop()!;
      breakCoalescing();
      return next;
    },

    reset() {
      past = [];
      future = [];
      breakCoalescing();
    }
  };
}
