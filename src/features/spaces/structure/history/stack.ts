import { beginSpaceMutation } from "./mutation-barrier";

export interface ReversibleSpaceChange {
  undo: () => Promise<void>;
  redo: () => Promise<void>;
}

export interface SpaceHistoryState {
  undoStack: readonly ReversibleSpaceChange[];
  redoStack: readonly ReversibleSpaceChange[];
  busy: boolean;
  pendingMutations: number;
}

const MAX_HISTORY_STACK = 100;
const activeTransactions = new WeakMap<SpaceHistoryState, ReversibleSpaceChange[][]>();

function createCompoundChange(entries: readonly ReversibleSpaceChange[]): ReversibleSpaceChange {
  return {
    undo: async () => {
      const reversed = entries.toReversed();
      const completed: ReversibleSpaceChange[] = [];
      try {
        for (const entry of reversed) {
          // oxlint-disable-next-line eslint/no-await-in-loop -- Compound undo must complete strictly in reverse mutation order.
          await entry.undo();
          completed.push(entry);
        }
      } catch (error) {
        for (const entry of completed.toReversed()) {
          try {
            // oxlint-disable-next-line eslint/no-await-in-loop -- Best-effort compensation restores original state before re-queueing.
            await entry.redo();
          } catch {
            break;
          }
        }
        throw error;
      }
    },
    redo: async () => {
      const completed: ReversibleSpaceChange[] = [];
      try {
        for (const entry of entries) {
          // oxlint-disable-next-line eslint/no-await-in-loop -- Compound redo must complete strictly in original mutation order.
          await entry.redo();
          completed.push(entry);
        }
      } catch (error) {
        for (const entry of completed.toReversed()) {
          try {
            // oxlint-disable-next-line eslint/no-await-in-loop -- Best-effort compensation restores pre-redo state before re-queueing.
            await entry.undo();
          } catch {
            break;
          }
        }
        throw error;
      }
    },
  };
}

// The stacks are held in a shallowReactive object, so every mutation replaces the array instead of
// editing it in place; otherwise `canUndo`/`canRedo` never observe a change.
export function recordSpaceHistory(state: SpaceHistoryState, entry: ReversibleSpaceChange): void {
  const stack = activeTransactions.get(state);
  const currentTx = stack?.at(-1);
  if (currentTx) {
    currentTx.push(entry);
    state.redoStack = [];
    return;
  }
  state.undoStack = [...state.undoStack, entry].slice(-MAX_HISTORY_STACK);
  state.redoStack = [];
}

/**
 * Buffers every history entry recorded until the returned commit callback runs and folds them into
 * a single atomic undo/redo entry, even when `undoStack` is already at `MAX_HISTORY_STACK`.
 */
export function beginSpaceHistoryTransaction(state: SpaceHistoryState): () => void {
  const buffer: ReversibleSpaceChange[] = [];
  const stack = activeTransactions.get(state);
  if (stack) stack.push(buffer);
  else activeTransactions.set(state, [buffer]);
  let finished = false;
  return () => {
    if (finished) return;
    finished = true;
    const active = activeTransactions.get(state);
    if (!active) return;
    const index = active.lastIndexOf(buffer);
    if (index === -1) return;
    active.splice(index, 1);
    if (active.length === 0) activeTransactions.delete(state);
    if (buffer.length === 0) return;
    const combined = buffer.length === 1 ? buffer[0]! : createCompoundChange(buffer);
    recordSpaceHistory(state, combined);
  };
}

export async function undoSpaceHistory(state: SpaceHistoryState): Promise<void> {
  if (state.busy || state.pendingMutations > 0) return;
  const entry = state.undoStack.at(-1);
  if (!entry) return;
  const releaseMutation = beginSpaceMutation(state);
  state.undoStack = state.undoStack.slice(0, -1);
  state.busy = true;
  try {
    await entry.undo();
    state.redoStack = [...state.redoStack, entry];
  } catch (error) {
    state.undoStack = [...state.undoStack, entry];
    throw error;
  } finally {
    state.busy = false;
    releaseMutation();
  }
}

export async function redoSpaceHistory(state: SpaceHistoryState): Promise<void> {
  if (state.busy || state.pendingMutations > 0) return;
  const entry = state.redoStack.at(-1);
  if (!entry) return;
  const releaseMutation = beginSpaceMutation(state);
  state.redoStack = state.redoStack.slice(0, -1);
  state.busy = true;
  try {
    await entry.redo();
    state.undoStack = [...state.undoStack, entry];
  } catch (error) {
    state.redoStack = [...state.redoStack, entry];
    throw error;
  } finally {
    state.busy = false;
    releaseMutation();
  }
}

export function combineRecentSpaceHistory(state: SpaceHistoryState, startIndex: number): void {
  const entries = state.undoStack.slice(startIndex);
  if (entries.length <= 1) return;
  state.undoStack = [...state.undoStack.slice(0, startIndex), createCompoundChange(entries)];
}

export function clearSpaceHistory(state: SpaceHistoryState): void {
  activeTransactions.delete(state);
  state.undoStack = [];
  state.redoStack = [];
}
