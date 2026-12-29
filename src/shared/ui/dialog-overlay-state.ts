import { computed, onBeforeUnmount, shallowRef, watch, type Ref } from "vue";

const openModalDialogCount = shallowRef(0);

/** True whenever any modal `UiDialog` is open above the workspace (used to hide native child webviews). */
export const hasOpenModalDialog = computed(() => openModalDialogCount.value > 0);

/** Tracks a single dialog instance's open state in the global modal overlay counter. */
export function useModalDialogPresence(open: Readonly<Ref<boolean>>): void {
  let counted = false;
  const sync = (isOpen: boolean) => {
    if (isOpen === counted) return;
    counted = isOpen;
    openModalDialogCount.value = Math.max(0, openModalDialogCount.value + (isOpen ? 1 : -1));
  };
  watch(open, sync, { immediate: true });
  onBeforeUnmount(() => sync(false));
}
