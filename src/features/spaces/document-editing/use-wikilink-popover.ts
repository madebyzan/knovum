import { useEventListener, useTimeoutFn } from "@vueuse/core";
import { onBeforeUnmount, shallowRef, type CSSProperties } from "vue";

import { positionAnchorRect } from "../../../shared/ui/anchor-position";

const WIKILINK_HOVER_OPEN_DELAY_MS = 280;
const WIKILINK_HOVER_CLOSE_DELAY_MS = 180;
const WIKILINK_HOVER_SWITCH_DELAY_MS = 120;
const PREVIEW_POSITION = { widthPx: 312, topFlipThresholdPx: 184 } as const;

type WikiLinkStateKind = "resolved" | "missing" | "unresolved";

export interface WikiLinkPopoverState {
  readonly trigger: HTMLElement;
  readonly linkState: WikiLinkStateKind;
  readonly targetNodeId: string | null;
  readonly targetTitle: string;
  readonly alias: string | null;
  readonly mode: "hover" | "pinned";
  readonly editing: boolean;
  readonly placement: "top" | "bottom";
  readonly style: CSSProperties;
}

function wikiLinkTriggerFrom(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>("[data-wikilink-state]");
}

function readTriggerMeta(trigger: HTMLElement) {
  const targetNodeId = trigger.getAttribute("data-wikilink-node-id")?.trim() || null;
  const rawState = trigger.getAttribute("data-wikilink-state");
  const linkState: WikiLinkStateKind =
    rawState === "resolved" ? "resolved" : rawState === "missing" ? "missing" : "unresolved";
  const targetTitle = trigger.getAttribute("data-wikilink-title") ?? "";
  const alias = trigger.getAttribute("data-wikilink-alias")?.trim() || null;
  return { targetNodeId, linkState, targetTitle, alias };
}

/**
 * Single unified popover controller for inline WikiLinks inside the document editor.
 * Hovering shows a pointer-bridged preview card; clicking an unresolved link, right-clicking any
 * link, or clicking Edit pins the exact same card in-place so two popups never fight or jump.
 */
export function useWikiLinkPopover() {
  const active = shallowRef<WikiLinkPopoverState>();
  let pendingTrigger: HTMLElement | undefined;

  function onKeyDown(event: KeyboardEvent) {
    const current = active.value;
    if (!current) return;
    if (event.key === "Escape") {
      if (current.editing) {
        cancelEdit();
        return;
      }
      dismiss();
      return;
    }
    if (current.mode === "hover" && !["Meta", "Control", "Alt", "Shift"].includes(event.key)) {
      dismiss();
    }
  }

  function onPointerDownOutside(event: PointerEvent) {
    const current = active.value;
    if (!current || current.mode !== "pinned") return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest("[data-testid='wikilink-preview']") || target === current.trigger) return;
    if (current.trigger.contains(target)) return;
    dismiss();
  }

  const dismissTarget = () => (active.value ? globalThis : null);
  useEventListener(dismissTarget, "keydown", onKeyDown);
  useEventListener(dismissTarget, "pointerdown", onPointerDownOutside, { capture: true });
  useEventListener(dismissTarget, "scroll", dismiss, { capture: true });
  useEventListener(dismissTarget, "resize", dismiss);

  const pendingOpen = useTimeoutFn(
    () => {
      const trigger = pendingTrigger;
      if (trigger?.isConnected && active.value?.mode !== "pinned") {
        showForTrigger(trigger, "hover", false);
      }
    },
    () => (active.value ? WIKILINK_HOVER_SWITCH_DELAY_MS : WIKILINK_HOVER_OPEN_DELAY_MS),
    { immediate: false },
  );
  const pendingClose = useTimeoutFn(
    () => {
      if (active.value?.mode === "pinned") return;
      active.value = undefined;
    },
    WIKILINK_HOVER_CLOSE_DELAY_MS,
    { immediate: false },
  );

  function dismiss() {
    pendingOpen.stop();
    pendingClose.stop();
    pendingTrigger = undefined;
    active.value = undefined;
  }

  function showForTrigger(trigger: HTMLElement, mode: "hover" | "pinned", editing: boolean) {
    const meta = readTriggerMeta(trigger);
    const { placement, style } = positionAnchorRect(trigger.getBoundingClientRect(), PREVIEW_POSITION);
    active.value = { trigger, ...meta, mode, editing, placement, style };
  }

  function pinForElement(trigger: HTMLElement, startEditing = false) {
    pendingOpen.stop();
    pendingClose.stop();
    pendingTrigger = undefined;
    showForTrigger(trigger, "pinned", startEditing);
  }

  function enterEdit() {
    if (!active.value) return;
    pendingClose.stop();
    active.value = { ...active.value, mode: "pinned", editing: true };
  }

  function cancelEdit() {
    if (!active.value) return;
    active.value = { ...active.value, editing: false };
  }

  function scheduleOpen(trigger: HTMLElement) {
    if (active.value?.mode === "pinned") return;
    pendingClose.stop();
    if (active.value?.trigger === trigger) {
      showForTrigger(trigger, "hover", false);
      return;
    }
    if (pendingTrigger === trigger && pendingOpen.isPending.value) return;
    pendingTrigger = trigger;
    pendingOpen.start();
  }

  function scheduleClose() {
    pendingOpen.stop();
    pendingTrigger = undefined;
    if (active.value?.mode === "hover") pendingClose.start();
  }

  function onBodyPointerOver(event: PointerEvent) {
    if (event.buttons !== 0) return;
    const trigger = wikiLinkTriggerFrom(event.target);
    if (trigger) scheduleOpen(trigger);
  }

  function onBodyPointerOut(event: PointerEvent) {
    const trigger = wikiLinkTriggerFrom(event.target);
    if (!trigger) return;
    if (wikiLinkTriggerFrom(event.relatedTarget) === trigger) return;
    scheduleClose();
  }

  function onPreviewPointerEnter() {
    pendingClose.stop();
  }

  onBeforeUnmount(dismiss);

  return {
    active,
    dismiss,
    pinForElement,
    enterEdit,
    cancelEdit,
    onBodyPointerOver,
    onBodyPointerOut,
    onPreviewPointerEnter,
    onPreviewPointerLeave: scheduleClose,
  };
}
