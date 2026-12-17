import { debounce } from "es-toolkit";
import { computed, onScopeDispose, shallowRef, watch, type Ref } from "vue";

import type { DuplicateNodeMatch } from "../../shared/contracts/generated/spaces/DuplicateNodeMatch";
import type { KnowledgeMatchResponse } from "../../shared/contracts/generated/spaces/KnowledgeMatchResponse";
import type { QuickCaptureDestination } from "../../shared/contracts/generated/spaces/QuickCaptureDestination";
import { extractPrimaryUrl } from "./quick-capture-classifier";
import { matchQuickCaptureKnowledge } from "./quick-capture-ipc";
import type { SelectedDestination } from "./quick-capture-submission";

export interface SuggestedDestination {
  readonly spaceId: string;
  readonly spaceTitle: string;
  readonly reasonTitle: string;
}

const MATCH_DEBOUNCE_MS = 180;
const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

function hasEnoughQueryChars(trimmed: string): boolean {
  return trimmed.length >= (CJK_PATTERN.test(trimmed) ? 2 : 3);
}

function extractCandidateDestinations(
  response: KnowledgeMatchResponse,
  destinations: QuickCaptureDestination[],
  trimmed: string,
  currentSpaceId: string | null,
): SuggestedDestination[] {
  const seen = new Set<string>();
  const results: SuggestedDestination[] = [];
  const pushCandidate = (spaceId: string, spaceTitle: string, reasonTitle: string) => {
    if (!spaceId || spaceId === currentSpaceId || seen.has(spaceId)) return;
    seen.add(spaceId);
    results.push({ spaceId, spaceTitle, reasonTitle: reasonTitle.trim() });
  };
  for (const item of response.related) {
    pushCandidate(item.spaceId, item.spaceTitle, item.title);
  }
  for (const item of response.objects) {
    pushCandidate(item.spaceId, item.spaceTitle, item.title);
  }
  const needle = trimmed.toLowerCase();
  for (const dest of destinations) {
    if (dest.kind === "inbox") continue;
    const title = dest.title.trim().toLowerCase();
    if (title.length >= 2 && (needle.includes(title) || title.includes(needle))) {
      pushCandidate(dest.spaceId, dest.title, "");
    }
  }
  return results;
}

export function useQuickCaptureIntelligence(options: {
  inputText: Ref<string>;
  destinations: Ref<QuickCaptureDestination[]>;
  selectedDestination: Ref<SelectedDestination>;
  destinationPinned: Ref<boolean>;
}) {
  const duplicateMatch = shallowRef<DuplicateNodeMatch | null>(null);
  const candidates = shallowRef<SuggestedDestination[]>([]);
  const dismissedSpaceIds = shallowRef<ReadonlySet<string>>(new Set());
  const isMatching = shallowRef(false);
  let generation = 0;

  const suggestedDestination = computed<SuggestedDestination | null>(() => {
    if (options.destinationPinned.value) return null;
    const currentSpaceId = options.selectedDestination.value.spaceId;
    return (
      candidates.value.find(
        (item) =>
          item.spaceId !== currentSpaceId && !dismissedSpaceIds.value.has(item.spaceId),
      ) ?? null
    );
  });

  function clearIntelligence() {
    generation += 1;
    scheduleMatch.cancel();
    isMatching.value = false;
    duplicateMatch.value = null;
    candidates.value = [];
    dismissedSpaceIds.value = new Set();
  }

  function dismissSuggestion() {
    const current = suggestedDestination.value;
    if (!current) return;
    const next = new Set(dismissedSpaceIds.value);
    next.add(current.spaceId);
    dismissedSpaceIds.value = next;
  }

  async function runMatch(trimmed: string, currentGen: number) {
    try {
      const response = await matchQuickCaptureKnowledge({
        url: extractPrimaryUrl(trimmed) ?? null,
        query: trimmed.slice(0, 240),
        limit: 6,
      });
      if (currentGen !== generation) return;
      duplicateMatch.value = response.duplicates[0] ?? null;
      candidates.value = options.destinationPinned.value
        ? []
        : extractCandidateDestinations(
            response,
            options.destinations.value,
            trimmed,
            options.selectedDestination.value.spaceId,
          );
    } catch {
      // Non-blocking intelligence hint
    } finally {
      if (currentGen === generation) {
        isMatching.value = false;
      }
    }
  }

  const scheduleMatch = debounce((trimmed: string, currentGen: number) => {
    void runMatch(trimmed, currentGen);
  }, MATCH_DEBOUNCE_MS);

  watch(options.inputText, (value) => {
    const trimmed = value.trim();
    if (!hasEnoughQueryChars(trimmed)) {
      clearIntelligence();
      return;
    }
    generation += 1;
    if (!options.destinationPinned.value) {
      isMatching.value = true;
    }
    scheduleMatch(trimmed, generation);
  });

  onScopeDispose(clearIntelligence);

  return {
    duplicateMatch,
    suggestedDestination,
    isMatching,
    dismissSuggestion,
    clearIntelligence,
  };
}
