import { useIntervalFn } from "@vueuse/core";
import { computed, ref } from "vue";

import { formatDurationMs } from "../../../../foundation/media/format-duration";

export function createRecordingTimer() {
  const elapsedMs = ref(0);
  const elapsedLabel = computed(() => formatDurationMs(elapsedMs.value));
  let accumulatedMs = 0;
  let segmentStartedAt: number | undefined;

  const ticker = useIntervalFn(
    () => {
      if (segmentStartedAt !== undefined) {
        elapsedMs.value = accumulatedMs + (performance.now() - segmentStartedAt);
      }
    },
    200,
    { immediate: false },
  );

  function start() {
    reset();
    segmentStartedAt = performance.now();
    ticker.resume();
  }

  function pause() {
    if (segmentStartedAt === undefined) return;
    accumulatedMs += performance.now() - segmentStartedAt;
    segmentStartedAt = undefined;
    elapsedMs.value = accumulatedMs;
    ticker.pause();
  }

  function resume() {
    if (segmentStartedAt !== undefined) return;
    segmentStartedAt = performance.now();
    ticker.resume();
  }

  function reset() {
    ticker.pause();
    accumulatedMs = 0;
    segmentStartedAt = undefined;
    elapsedMs.value = 0;
  }

  return { elapsedMs, elapsedLabel, start, pause, resume, reset };
}
