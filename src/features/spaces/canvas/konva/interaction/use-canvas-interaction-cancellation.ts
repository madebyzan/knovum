import { toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";

interface InteractionCancellationOptions {
  cancelConnector(): void;
  cancelGesture(): boolean;
  cancelNodeDrag(): void;
  cancelPointer(): void;
  cancelStructurePreview(): void;
  clearSelection(): void;
  connectorDraft: MaybeRefOrGetter<unknown>;
  directManipulation: MaybeRefOrGetter<unknown>;
  enterableContentId: Ref<string | undefined>;
  exitGroup(): void;
  groupScopePath(): readonly string[];
  interactionEnabled(): boolean;
  marquee: MaybeRefOrGetter<unknown>;
  panning: MaybeRefOrGetter<boolean>;
  tool(): unknown;
  directManipulationChanged(active: boolean): void;
}

export function useCanvasInteractionCancellation(options: InteractionCancellationOptions) {
  watch(
    () => toValue(options.directManipulation) !== undefined || toValue(options.panning),
    options.directManipulationChanged,
  );
  watch(options.tool, resetTransientInteraction);
  watch(options.interactionEnabled, (enabled) => {
    if (!enabled) suspendInteraction();
  });

  function resetTransientInteraction() {
    options.cancelPointer();
    options.cancelConnector();
    options.cancelStructurePreview();
    options.enterableContentId.value = undefined;
  }

  function suspendInteraction() {
    options.cancelNodeDrag();
    options.cancelGesture();
    resetTransientInteraction();
  }

  function cancelInteraction() {
    if (options.enterableContentId.value) {
      options.enterableContentId.value = undefined;
      return;
    }
    if (toValue(options.connectorDraft)) return options.cancelConnector();
    if (toValue(options.marquee) || toValue(options.panning)) return options.cancelPointer();
    options.cancelNodeDrag();
    options.cancelStructurePreview();
    if (options.cancelGesture()) return options.cancelPointer();
    if (options.groupScopePath().length) return options.exitGroup();
    options.clearSelection();
  }

  return { cancelInteraction, suspendInteraction };
}
