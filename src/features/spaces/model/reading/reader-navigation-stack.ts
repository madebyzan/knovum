import {
  cloneReaderLocationSnapshot,
  sameReaderLocation,
  type ReaderLocationSnapshot,
  type ReaderPaneKind,
  type ReaderViewState,
} from "./reader-navigation-snapshot";

export const DEFAULT_MAX_NAVIGATION_DEPTH = 40;

export interface ReaderNavigationStack<
  T extends ReaderLocationSnapshot = ReaderLocationSnapshot,
> {
  readonly entries: readonly T[];
  readonly index: number;
}

export const EMPTY_NAVIGATION_STACK: ReaderNavigationStack = {
  entries: [],
  index: -1,
};

export function createNavigationStack<T extends ReaderLocationSnapshot>(
  initial?: T,
): ReaderNavigationStack<T> {
  if (!initial) return { entries: [], index: -1 };
  return { entries: [initial], index: 0 };
}

export function currentNavigationEntry<T extends ReaderLocationSnapshot>(
  stack: ReaderNavigationStack<T>,
): T | undefined {
  return stack.index >= 0 ? stack.entries[stack.index] : undefined;
}

export function canStepBack(stack: ReaderNavigationStack): boolean {
  return stack.index > 0;
}

export function canStepForward(stack: ReaderNavigationStack): boolean {
  return stack.index >= 0 && stack.index < stack.entries.length - 1;
}

/**
 * Pushes a new reading position onto the stack:
 * - Truncates any forward branch after `stack.index`.
 * - Coalesces identical consecutive `(nodeId, pane, locator, quote)` activations without duplicating.
 * - Preserves distinct locations within the same document as separate history entries.
 * - Trims oldest entries beyond `maxDepth`.
 */
export function pushNavigationEntry(
  stack: ReaderNavigationStack,
  nextEntry: ReaderLocationSnapshot,
  maxDepth = DEFAULT_MAX_NAVIGATION_DEPTH,
): ReaderNavigationStack {
  const head = stack.entries
    .slice(0, Math.max(0, stack.index + 1))
    .map(cloneReaderLocationSnapshot);
  const current = head.at(-1);
  const normalized = cloneReaderLocationSnapshot(nextEntry);

  if (sameReaderLocation(current, normalized)) {
    head[head.length - 1] = {
      ...current,
      ...normalized,
      ...(normalized.viewState
        ? { viewState: { ...normalized.viewState } }
        : current?.viewState
          ? { viewState: { ...current.viewState } }
          : {}),
    };
  } else {
    head.push(normalized);
  }

  const trimmed = head.slice(-Math.max(1, maxDepth));
  return {
    entries: trimmed,
    index: trimmed.length - 1,
  };
}

export function stepNavigationStack(
  stack: ReaderNavigationStack,
  delta: -1 | 1,
): ReaderNavigationStack {
  const nextIndex = stack.index + delta;
  if (nextIndex < 0 || nextIndex >= stack.entries.length) return stack;
  return { entries: stack.entries, index: nextIndex };
}

export function jumpNavigationStack(
  stack: ReaderNavigationStack,
  targetIndex: number,
): ReaderNavigationStack {
  if (targetIndex < 0 || targetIndex >= stack.entries.length || targetIndex === stack.index) {
    return stack;
  }
  return { entries: stack.entries, index: targetIndex };
}

export function updateCurrentEntryViewState(
  stack: ReaderNavigationStack,
  viewState: ReaderViewState,
): ReaderNavigationStack {
  const current = currentNavigationEntry(stack);
  if (!current) return stack;
  const entries = stack.entries.slice();
  entries[stack.index] = { ...current, viewState: { ...viewState } };
  return { entries, index: stack.index };
}

export function updateCurrentEntryPane(
  stack: ReaderNavigationStack,
  pane: ReaderPaneKind,
): ReaderNavigationStack {
  const current = currentNavigationEntry(stack);
  if (!current || current.pane === pane) return stack;
  const entries = stack.entries.slice();
  entries[stack.index] = { ...current, pane };
  return { entries, index: stack.index };
}
