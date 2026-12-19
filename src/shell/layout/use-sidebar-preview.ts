import { useTimeoutFn } from "@vueuse/core";
import { readonly, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

/**
 * Spatial hover zones that participate in unpinned left-sidebar preview:
 * - Trigger zones (`edge`, `toggle`) can initiate delayed preview open and keep an open preview alive.
 * - Surface zones (`surface`, `controls`) never initiate preview on their own, but keep an already-open
 *   preview alive while the pointer moves across the floating sidebar and its titlebar controls (`< >`).
 */
export type SidebarPreviewZone = "edge" | "toggle" | "surface" | "controls";

const TRIGGER_ZONES: ReadonlySet<SidebarPreviewZone> = new Set(["edge", "toggle"]);

/**
 * Single-source hover-intent timings:
 * - Open delay (180ms) prevents hover preview from popping before a direct pin click or pass-through.
 * - Close delay (220ms) gives natural slack when moving between edge/controls and the floating sidebar.
 * - Collapse cooldown (320ms > 240ms CSS motion) prevents immediate re-trigger right after collapsing.
 */
export const SIDEBAR_PREVIEW_OPEN_DELAY_MS = 180;
export const SIDEBAR_PREVIEW_CLOSE_DELAY_MS = 220;
export const SIDEBAR_COLLAPSE_COOLDOWN_MS = 320;

interface SidebarPreviewOptions {
  pinned: MaybeRefOrGetter<boolean>;
}

export function useSidebarPreview(options: SidebarPreviewOptions) {
  const previewOpen = shallowRef(false);
  const activeZones = new Set<SidebarPreviewZone>();
  let suppressUntilMs = 0;

  const hasTriggerZone = () => activeZones.has("edge") || activeZones.has("toggle");
  const isPinned = () => toValue(options.pinned);

  const { start: startOpenTimer, stop: stopOpenTimer } = useTimeoutFn(
    () => {
      if (isPinned() || Date.now() < suppressUntilMs) return;
      if (activeZones.size === 0) return;
      // The edge hotzone unmounts once the sidebar becomes visible, so it cannot emit pointerleave.
      // Clear only the unmounting zone; persistent zones (e.g. toggle button) remain accurately tracked.
      activeZones.delete("edge");
      previewOpen.value = true;
    },
    SIDEBAR_PREVIEW_OPEN_DELAY_MS,
    { immediate: false },
  );

  const { start: startCloseTimer, stop: stopCloseTimer } = useTimeoutFn(
    () => {
      if (activeZones.size === 0) previewOpen.value = false;
    },
    SIDEBAR_PREVIEW_CLOSE_DELAY_MS,
    { immediate: false },
  );

  function enterZone(zone: SidebarPreviewZone) {
    activeZones.add(zone);
    if (isPinned()) return;
    stopCloseTimer();
    if (TRIGGER_ZONES.has(zone) && !previewOpen.value && Date.now() >= suppressUntilMs) {
      startOpenTimer();
    }
  }

  function leaveZone(zone: SidebarPreviewZone) {
    activeZones.delete(zone);
    if (!hasTriggerZone()) stopOpenTimer();
    if (!isPinned() && previewOpen.value && activeZones.size === 0) {
      stopCloseTimer();
      startCloseTimer();
    }
  }

  function closePreview() {
    activeZones.clear();
    stopOpenTimer();
    stopCloseTimer();
    previewOpen.value = false;
  }

  function resetForPin() {
    closePreview();
    suppressUntilMs = 0;
  }

  function beginCollapseCooldown() {
    closePreview();
    suppressUntilMs = Date.now() + SIDEBAR_COLLAPSE_COOLDOWN_MS;
  }

  watch(
    isPinned,
    (pinned) => {
      if (pinned) resetForPin();
      else closePreview();
    },
    { flush: "sync" },
  );

  return {
    previewOpen: readonly(previewOpen),
    enterZone,
    leaveZone,
    closePreview,
    resetForPin,
    beginCollapseCooldown,
  };
}
