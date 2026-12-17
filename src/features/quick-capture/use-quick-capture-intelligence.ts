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

const PASTE_MATCH_DELAY_MS = 80;
const BOUNDARY_MATCH_DELAY_MS = 240;
const TYPING_MATCH_DELAY_MS = 420;
const INDICATOR_DELAY_MS = 120;
const BULK_INSERT_MIN_DELTA = 12;
const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const PHRASE_BOUNDARY_PATTERN = /[\s.,!?;:。，！？；：、]$/;

function hasEnoughQueryChars(trimmed: string): boolean {
  return trimmed.length >= (CJK_PATTERN.test(trimmed) ? 2 : 3);
}

function resolveMatchDelayMs(rawValue: string, trimmed: string, prevTrimmedLength: number): number {
  const delta = Math.abs(trimmed.length - prevTrimmedLength);
  if (delta >= BULK_INSERT_MIN_DELTA || extractPrimaryUrl(trimmed) !== null) {
    return PASTE_MATCH_DELAY_MS;
  }
  if (PHRASE_BOUNDARY_PATTERN.test(rawValue)) {
    return BOUNDARY_MATCH_DELAY_MS;
  }
  return TYPING_MATCH_DELAY_MS;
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
  isComposing: Ref<boolean>;
  destinations: Ref<QuickCaptureDestination[]>;
  selectedDestination: Ref<SelectedDestination>;
  destinationPinned: Ref<boolean>;
}) {
  const duplicateMatch = shallowRef<DuplicateNodeMatch | null>(null);
  const candidates = shallowRef<SuggestedDestination[]>([]);
  const dismissedSpaceIds = shallowRef<ReadonlySet<string>>(new Set());
  const isMatching = shallowRef(false);

  let generation = 0;
  let lastQueriedNormalized = "";
  let matchTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  let indicatorTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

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

  function clearTimers() {
    if (matchTimer !== null) {
      globalThis.clearTimeout(matchTimer);
      matchTimer = null;
    }
    if (indicatorTimer !== null) {
      globalThis.clearTimeout(indicatorTimer);
      indicatorTimer = null;
    }
  }

  function clearIntelligence() {
    generation += 1;
    clearTimers();
    lastQueriedNormalized = "";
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

  async function runMatch(trimmed: string, normalized: string, currentGen: number) {
    lastQueriedNormalized = normalized;
    if (!options.destinationPinned.value) {
      indicatorTimer = globalThis.setTimeout(() => {
        if (currentGen === generation) isMatching.value = true;
      }, INDICATOR_DELAY_MS);
    }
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
        if (indicatorTimer !== null) {
          globalThis.clearTimeout(indicatorTimer);
          indicatorTimer = null;
        }
        isMatching.value = false;
      }
    }
  }

  function scheduleFromInput(rawValue: string, prevTrimmedLength: number) {
    if (options.isComposing.value) return;
    const trimmed = rawValue.trim();
    if (!hasEnoughQueryChars(trimmed)) {
      clearIntelligence();
      return;
    }
    const normalized = trimmed.replace(/\s+/g, " ");
    if (normalized === lastQueriedNormalized) return;

    generation += 1;
    clearTimers();
    isMatching.value = false;
    const currentGen = generation;
    const delayMs = resolveMatchDelayMs(rawValue, trimmed, prevTrimmedLength);
    matchTimer = globalThis.setTimeout(() => {
      matchTimer = null;
      void runMatch(trimmed, normalized, currentGen);
    }, delayMs);
  }

  watch(options.inputText, (value, prevValue) => {
    scheduleFromInput(value, prevValue.trim().length);
  });

  watch(options.isComposing, (composing) => {
    if (!composing) {
      scheduleFromInput(options.inputText.value, 0);
    }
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
