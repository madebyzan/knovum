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

interface QueuedMatch {
  readonly trimmed: string;
  readonly normalized: string;
  readonly gen: number;
}

const PASTE_MATCH_DELAY_MS = 160;
const TYPING_SETTLE_DELAY_MS = 650;
const INDICATOR_DELAY_MS = 80;
const BULK_INSERT_MIN_DELTA = 12;
const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

function hasEnoughQueryChars(trimmed: string): boolean {
  return trimmed.length >= (CJK_PATTERN.test(trimmed) ? 2 : 3);
}

function resolveMatchDelayMs(trimmed: string, prevLength: number, fromCompositionEnd: boolean): number {
  const delta = Math.abs(trimmed.length - prevLength);
  if ((!fromCompositionEnd && delta >= BULK_INSERT_MIN_DELTA) || extractPrimaryUrl(trimmed) !== null) {
    return PASTE_MATCH_DELAY_MS;
  }
  return TYPING_SETTLE_DELAY_MS;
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
  for (const item of response.related) pushCandidate(item.spaceId, item.spaceTitle, item.title);
  for (const item of response.objects) pushCandidate(item.spaceId, item.spaceTitle, item.title);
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
  let inFlight = false;
  let lastObservedLength = 0;
  let lastQueriedNormalized = "";
  let pendingQuery: QueuedMatch | null = null;
  let matchTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  let indicatorTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  const suggestedDestination = computed<SuggestedDestination | null>(() => {
    if (options.destinationPinned.value) return null;
    const currentSpaceId = options.selectedDestination.value.spaceId;
    return (
      candidates.value.find(
        (item) => item.spaceId !== currentSpaceId && !dismissedSpaceIds.value.has(item.spaceId),
      ) ?? null
    );
  });

  function clearIndicatorTimer() {
    if (indicatorTimer === null) return;
    globalThis.clearTimeout(indicatorTimer);
    indicatorTimer = null;
  }

  function clearTimers() {
    if (matchTimer !== null) {
      globalThis.clearTimeout(matchTimer);
      matchTimer = null;
    }
    clearIndicatorTimer();
  }

  function clearIntelligence() {
    generation += 1;
    clearTimers();
    pendingQuery = null;
    lastObservedLength = 0;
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

  function applyMatchResponse(response: KnowledgeMatchResponse, trimmed: string) {
    duplicateMatch.value = response.duplicates[0] ?? null;
    candidates.value = options.destinationPinned.value
      ? []
      : extractCandidateDestinations(
          response,
          options.destinations.value,
          trimmed,
          options.selectedDestination.value.spaceId,
        );
  }

  function settleMatch(currentGen: number) {
    inFlight = false;
    clearIndicatorTimer();
    const queued = pendingQuery;
    pendingQuery = null;
    if (queued && queued.gen === generation && queued.normalized !== lastQueriedNormalized) {
      void runMatch(queued.trimmed, queued.normalized, queued.gen);
      return;
    }
    if (currentGen === generation) isMatching.value = false;
  }

  async function runMatch(trimmed: string, normalized: string, currentGen: number) {
    if (inFlight) {
      pendingQuery = { trimmed, normalized, gen: currentGen };
      return;
    }
    inFlight = true;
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
      if (currentGen === generation) applyMatchResponse(response, trimmed);
    } catch {
      // Non-blocking intelligence hint
    } finally {
      settleMatch(currentGen);
    }
  }

  function scheduleFromInput(rawValue: string, fromCompositionEnd: boolean) {
    if (options.isComposing.value) return;
    const trimmed = rawValue.trim();
    const prevLength = lastObservedLength;
    lastObservedLength = trimmed.length;
    if (!hasEnoughQueryChars(trimmed)) {
      clearIntelligence();
      return;
    }
    const normalized = trimmed.replace(/\s+/g, " ");
    if (normalized === lastQueriedNormalized) return;

    generation += 1;
    pendingQuery = null;
    clearTimers();
    const currentGen = generation;
    const delayMs = resolveMatchDelayMs(trimmed, prevLength, fromCompositionEnd);
    matchTimer = globalThis.setTimeout(() => {
      matchTimer = null;
      void runMatch(trimmed, normalized, currentGen);
    }, delayMs);
  }

  watch(options.inputText, (value) => scheduleFromInput(value, false));
  watch(options.isComposing, (composing) => {
    if (!composing) scheduleFromInput(options.inputText.value, true);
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
