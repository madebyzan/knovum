import { refAutoReset, useTimeoutFn } from "@vueuse/core";
import { shallowRef, watch, type Ref } from "vue";

const AUTO_HIDE_DELAY_MS = 2000;
const FLASH_FEEDBACK_MS = 450;

export function useVideoPlayerOverlay(playing: Ref<boolean>) {
  const controlsVisible = shallowRef(true);
  // Both timers clear themselves on scope dispose, and each write restarts the flash countdown.
  const flashFeedback = refAutoReset<"play" | "pause" | undefined>(undefined, FLASH_FEEDBACK_MS);
  const autoHide = useTimeoutFn(() => (controlsVisible.value = false), AUTO_HIDE_DELAY_MS, {
    immediate: false,
  });

  function scheduleAutoHide() {
    autoHide.stop();
    if (playing.value) autoHide.start();
  }

  function wakeControls() {
    controlsVisible.value = true;
    scheduleAutoHide();
  }

  function handlePointerLeave() {
    autoHide.stop();
    if (playing.value) controlsVisible.value = false;
  }

  function triggerFlash(action: "play" | "pause") {
    flashFeedback.value = action;
  }

  watch(playing, (isPlaying) => {
    if (isPlaying) {
      scheduleAutoHide();
    } else {
      autoHide.stop();
      controlsVisible.value = true;
    }
  });

  return {
    controlsVisible,
    flashFeedback,
    handlePointerLeave,
    triggerFlash,
    wakeControls,
  };
}
