import { nextTick, onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import type { CanvasExchangePort } from "../../canvas-exchange/canvas-exchange-port";
import { registerCanvasExchangePort } from "../../canvas-exchange/canvas-exchange-session";
import type { CanvasEditorPort } from "../../canvas/core/contracts/canvas-editor-port";
import { useCanvasToolStore } from "../../canvas/host/canvas-tool-store";
import { registerCanvasEditor } from "../../session/canvas/editor-session";
import { useSpaceStore } from "../../session/space-store";
import type { CanvasContentLayoutCoordinator } from "./canvas-content-layout-coordinator";
import type { useCanvasNavigationRequests } from "./use-canvas-navigation-requests";

interface SpaceCanvasLifecycleOptions {
  contentLayout: CanvasContentLayoutCoordinator;
  navigation: ReturnType<typeof useCanvasNavigationRequests>;
  spaceId: MaybeRefOrGetter<string>;
}

/**
 * Coordinates registration of the single persistent canvas editor and exchange port across Space
 * switches without detaching or recreating the underlying Konva stage.
 */
export function useSpaceCanvasLifecycle(options: SpaceCanvasLifecycleOptions) {
  const store = useSpaceStore();
  const tools = useCanvasToolStore();
  const error = shallowRef<string>();
  let activeEditor: CanvasEditorPort | undefined;
  let observedSpaceId: string | undefined;
  let detachEditor: (() => void) | undefined;
  let detachOverviewObserver: (() => void) | undefined;
  let detachExchange: (() => void) | undefined;

  function reportError(cause: unknown) {
    const message = getErrorMessage(cause);
    if (activeEditor) {
      toast.error(message);
      return;
    }
    error.value = message;
  }

  function observeEditorOverview(editor: CanvasEditorPort) {
    detachOverviewObserver?.();
    observedSpaceId = toValue(options.spaceId);
    let previous = editor.getDocument();
    detachOverviewObserver = editor.observeDocument((document) => {
      if (toValue(options.spaceId) !== observedSpaceId) {
        observedSpaceId = toValue(options.spaceId);
        previous = document;
        return;
      }
      if (document.nodes !== previous.nodes || document.relationStyles !== previous.relationStyles) {
        store.markCanvasOverviewDirty();
      }
      previous = document;
    });
  }

  function attachEditor(editor: CanvasEditorPort) {
    detachEditor?.();
    activeEditor = editor;
    detachEditor = registerCanvasEditor(editor);
    observeEditorOverview(editor);
    options.contentLayout.sync();
    error.value = undefined;
    options.navigation.consumePending();
  }

  function attachExchange(exchange: CanvasExchangePort) {
    detachExchange?.();
    detachExchange = registerCanvasExchangePort(exchange);
  }

  function detach() {
    activeEditor = undefined;
    observedSpaceId = undefined;
    detachOverviewObserver?.();
    detachOverviewObserver = undefined;
    detachEditor?.();
    detachEditor = undefined;
    detachExchange?.();
    detachExchange = undefined;
  }

  watch(
    () => toValue(options.spaceId),
    (nextSpaceId) => {
      tools.resetTool();
      error.value = undefined;
      void nextTick(() => {
        if (!activeEditor || toValue(options.spaceId) !== nextSpaceId) return;
        options.contentLayout.sync();
        options.navigation.consumePending();
      });
    },
    { flush: "sync" },
  );

  onBeforeUnmount(() => {
    tools.resetTool();
    detach();
  });

  return {
    attachEditor,
    attachExchange,
    error,
    reportError,
  };
}
