import { watchDebounced } from "@vueuse/core";
import { computed, ref, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import type { ReaderFindController } from "./reader-find-controller";

interface VirtualizedBlockFindOptions {
  texts: MaybeRefOrGetter<readonly string[]>;
  scrollToIndex: (index: number) => void;
}

/**
 * In-document Cmd/Ctrl+F finder backed by source block text rather than mounted DOM nodes,
 * enabling accurate match counting and jump-to-match across `@tanstack/vue-virtual` lists.
 */
export function useVirtualizedBlockFind(options: VirtualizedBlockFindOptions): ReaderFindController & {
  activeMatchBlockIndex: Readonly<{ value: number | undefined }>;
  handleKeyDown(event: KeyboardEvent): boolean;
} {
  const open = shallowRef(false);
  const query = ref("");
  const matched = shallowRef<readonly number[]>([]);
  const matchIndex = shallowRef(0);
  const activeMatchBlockIndex = computed(() => matched.value[matchIndex.value]);

  function focusMatch(nextCursor: number) {
    const list = matched.value;
    if (!list.length) return;
    const normalized = ((nextCursor % list.length) + list.length) % list.length;
    matchIndex.value = normalized;
    options.scrollToIndex(list[normalized]!);
  }

  watchDebounced(
    [query, () => toValue(options.texts)],
    ([value, source]) => {
      if (!open.value) return;
      const needle = value.trim().toLowerCase();
      if (!needle) {
        matched.value = [];
        matchIndex.value = 0;
        return;
      }
      const hits: number[] = [];
      for (let index = 0; index < source.length; index += 1) {
        if (source[index]!.toLowerCase().includes(needle)) hits.push(index);
      }
      matched.value = hits;
      matchIndex.value = 0;
      if (hits.length) options.scrollToIndex(hits[0]!);
    },
    { debounce: 90 },
  );

  function reset() {
    open.value = false;
    query.value = "";
    matched.value = [];
    matchIndex.value = 0;
  }

  function toggle() {
    if (open.value) reset();
    else open.value = true;
  }

  function handleKeyDown(event: KeyboardEvent): boolean {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
      event.preventDefault();
      open.value = true;
      return true;
    }
    if (event.key === "Escape" && open.value) {
      reset();
      return true;
    }
    return false;
  }

  return {
    activeMatchBlockIndex,
    open,
    query,
    matchIndex,
    matched,
    toggle,
    next: () => focusMatch(matchIndex.value + 1),
    prev: () => focusMatch(matchIndex.value - 1),
    reset,
    handleKeyDown,
  };
}
