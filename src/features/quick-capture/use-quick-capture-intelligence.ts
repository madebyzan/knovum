import { debounce } from "es-toolkit";
import { onScopeDispose, shallowRef, watch, type Ref } from "vue";

import type { DuplicateNodeMatch } from "../../shared/contracts/generated/spaces/DuplicateNodeMatch";
import { extractPrimaryUrl } from "./quick-capture-classifier";
import { matchQuickCaptureKnowledge } from "./quick-capture-ipc";
import type { SelectedDestination } from "./quick-capture-submission";

export interface SuggestedDestination {
  readonly spaceId: string;
  readonly spaceTitle: string;
  readonly reasonTitle: string;
}

const MATCH_DEBOUNCE_MS = 220;
const MIN_MATCH_CHARS = 4;

export function useQuickCaptureIntelligence(options: {
  inputText: Ref<string>;
  selectedDestination: Ref<SelectedDestination>;
  destinationPinned: Ref<boolean>;
}) {
  const duplicateMatch = shallowRef<DuplicateNodeMatch | null>(null);
  const suggestedDestination = shallowRef<SuggestedDestination | null>(null);
  let generation = 0;

  function clearIntelligence() {
    generation += 1;
    scheduleMatch.cancel();
    duplicateMatch.value = null;
    suggestedDestination.value = null;
  }

  async function runMatch(trimmed: string, currentGen: number) {
    try {
      const response = await matchQuickCaptureKnowledge({
        url: extractPrimaryUrl(trimmed) ?? null,
        query: trimmed.slice(0, 240),
        limit: 4,
      });
      if (currentGen !== generation) return;
      duplicateMatch.value = response.duplicates[0] ?? null;
      if (options.destinationPinned.value) return;
      const topMatch = response.related.find(
        (item) => item.spaceId !== options.selectedDestination.value.spaceId,
      );
      suggestedDestination.value = topMatch
        ? { spaceId: topMatch.spaceId, spaceTitle: topMatch.spaceTitle, reasonTitle: topMatch.title }
        : null;
    } catch {
      // Non-blocking intelligence hint
    }
  }

  const scheduleMatch = debounce((trimmed: string, currentGen: number) => {
    void runMatch(trimmed, currentGen);
  }, MATCH_DEBOUNCE_MS);

  watch(options.inputText, (value) => {
    const trimmed = value.trim();
    if (trimmed.length < MIN_MATCH_CHARS) {
      clearIntelligence();
      return;
    }
    generation += 1;
    scheduleMatch(trimmed, generation);
  });

  onScopeDispose(clearIntelligence);

  return {
    duplicateMatch,
    suggestedDestination,
    clearIntelligence,
  };
}
