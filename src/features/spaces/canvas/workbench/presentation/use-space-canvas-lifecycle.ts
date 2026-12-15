import { onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { CanvasExchangePort } from "../../../canvas-exchange/canvas-exchange-port";
import { registerCanvasExchangePort } from "../../../canvas-exchange/canvas-exchange-session";
import { registerCanvasEditor } from "../../../session/canvas/editor-session";
import { useSpaceStore } from "../../../session/space-store";
import type { CanvasEditorPort } from "../../core/contracts/canvas-editor-port";
import { useCanvasToolStore } from "../../host/canvas-tool-store";
import type { CanvasContentLayoutCoordinator } from "./canvas-content-layout-coordinator";
import type { useCanvasNavigationRequests } from "./use-canvas-navigation-requests";

interface SpaceCanvasLifecycleOptions {
  contentLayout: CanvasContentLayoutCoordinator;
  navigation: ReturnType<typeof useCanvasNavigationRequests>;
  spaceId: MaybeRefOrGetter<string>;
}

export function useSpaceCanvasLifecycle(options: SpaceCanvasLifecycleOptions) {
  const store = useSpaceStore();
  const tools = useCanvasToolStore();
  const error = shallowRef<string>();
  const editorsBySpaceId = new Map<string, CanvasEditorPort>();
  const exchangesBySpaceId = new Map<string, CanvasExchangePort>();
  let activeAttachedSpaceId: string | undefined;
  let activeExchangeSpaceId: string | undefined;
  let detachEditor: (() => void) | undefined;
  let detachOverviewObserver: (() => void) | undefined;
  let detachExchange: (() => void) | undefined;

  function reportError(cause: unknown) {
    error.value = getErrorMessage(cause);
  }

  function activateEditor(spaceId: string, editor: CanvasEditorPort) {
    detachOverviewObserver?.();
    detachEditor?.();
    activeAttachedSpaceId = spaceId;
    detachEditor = registerCanvasEditor(editor);
    let previous = editor.getDocument();
    detachOverviewObserver = editor.observeDocument((document) => {
      if (toValue(options.spaceId) !== spaceId) return;
      if (document.nodes !== previous.nodes || document.relationStyles !== previous.relationStyles)
        store.markCanvasOverviewDirty();
      previous = document;
    });
    options.contentLayout.sync();
    error.value = undefined;
    options.navigation.consumePending();
  }

  function activateExchange(spaceId: string, exchange: CanvasExchangePort) {
    detachExchange?.();
    activeExchangeSpaceId = spaceId;
    detachExchange = registerCanvasExchangePort(exchange);
  }

  function attachEditor(editor: CanvasEditorPort) {
    attachEditorForSpace(toValue(options.spaceId), editor);
  }

  function attachEditorForSpace(spaceId: string, editor: CanvasEditorPort) {
    editorsBySpaceId.set(spaceId, editor);
    if (toValue(options.spaceId) === spaceId) activateEditor(spaceId, editor);
  }

  function attachExchangeForSpace(spaceId: string, exchange: CanvasExchangePort) {
    exchangesBySpaceId.set(spaceId, exchange);
    if (toValue(options.spaceId) === spaceId) activateExchange(spaceId, exchange);
  }

  function releaseSpace(spaceId: string) {
    editorsBySpaceId.delete(spaceId);
    exchangesBySpaceId.delete(spaceId);
    if (activeAttachedSpaceId === spaceId || activeExchangeSpaceId === spaceId) detach();
  }

  function detach() {
    activeAttachedSpaceId = undefined;
    activeExchangeSpaceId = undefined;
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
      detach();
      error.value = undefined;
      const existingEditor = editorsBySpaceId.get(nextSpaceId);
      if (existingEditor) activateEditor(nextSpaceId, existingEditor);
      const existingExchange = exchangesBySpaceId.get(nextSpaceId);
      if (existingExchange) activateExchange(nextSpaceId, existingExchange);
    },
    { flush: "sync" },
  );
  onBeforeUnmount(() => {
    tools.resetTool();
    detach();
    editorsBySpaceId.clear();
    exchangesBySpaceId.clear();
  });
  return {
    attachEditor,
    attachEditorForSpace,
    attachExchangeForSpace,
    error,
    releaseSpace,
    reportError,
  };
}
