import { useTextSelection } from "@vueuse/core";
import { uniq } from "es-toolkit";
import { computed, toValue, type MaybeRefOrGetter } from "vue";

import type { AnswerPassage } from "../../model/conversations/answer-capture";
import { extractReaderRangeText, rangeCoversPoint } from "../../model/reading/reader-location-resolvers";

/** Half the selection bar's width: keeps the bar inside the message when a selection reaches an edge. */
const BAR_HALF_WIDTH = 72;

/**
 * The passage a person selected inside one answer, and where its bar goes. Positions are relative
 * to `container`, which scrolls with the selection, so the bar stays on the text.
 */
export function useAnswerSelection(container: MaybeRefOrGetter<HTMLElement | null>) {
  const { selection, ranges } = useTextSelection();
  const range = computed(() => {
    const [candidate] = ranges.value;
    const host = toValue(container);
    return candidate && !candidate.collapsed && host?.contains(candidate.commonAncestorContainer)
      ? candidate
      : undefined;
  });
  const passage = computed(() => {
    const host = toValue(container);
    return range.value && host ? rangePassage(range.value, host) : undefined;
  });
  const anchor = computed(() => {
    const host = toValue(container);
    if (!range.value || !passage.value || !host) return undefined;
    const box = range.value.getBoundingClientRect();
    const frame = host.getBoundingClientRect();
    const center = box.left - frame.left + box.width / 2;
    return {
      left: Math.min(
        Math.max(center, BAR_HALF_WIDTH),
        Math.max(frame.width - BAR_HALF_WIDTH, BAR_HALF_WIDTH),
      ),
      top: box.top - frame.top,
    };
  });

  /** Whether a viewport point is on the selected words, where a press starts dragging them. */
  function covers(point: { x: number; y: number }) {
    return rangeCoversPoint(range.value, point);
  }

  return { passage, anchor, covers, clear: () => selection.value?.removeAllRanges() };
}

/** The selection inside `host` as a passage, or nothing when it holds no words. */
export function rangePassage(range: Range, host: HTMLElement): AnswerPassage | undefined {
  const text = extractReaderRangeText(range);
  return text ? { text, citations: citedAround(range, host) } : undefined;
}

const BLOCK_SELECTOR = "p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, tr";

/**
 * The citations of every block the selection touches. A citation closes the sentence it backs, and
 * people select the claim without reaching for the badge after it.
 */
function citedAround(range: Range, host: HTMLElement) {
  const around = range.cloneRange();
  const blockOf = (node: Node) => {
    const block = (node instanceof Element ? node : node.parentElement)?.closest(BLOCK_SELECTOR);
    return block && host.contains(block) ? block : undefined;
  };
  const first = blockOf(range.startContainer);
  const last = blockOf(range.endContainer);
  if (first) around.setStartBefore(first);
  if (last) around.setEndAfter(last);
  const badges = around.cloneContents().querySelectorAll<HTMLElement>(".ui-citation[data-citation-index]");
  return uniq([...badges].map((badge) => Number(badge.dataset.citationIndex)));
}
