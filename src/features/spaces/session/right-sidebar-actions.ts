import type { CanvasBackgroundPattern } from "../../../shared/contracts/generated/core/CanvasBackgroundPattern";
import type { ConversationScope } from "../model/conversations/conversation-scope";
import type { KnowledgePeekTarget } from "../model/knowledge/knowledge-peek-target";
import type { SpacePlacement } from "./canvas/navigation-requests";
import type { SpaceState } from "./session-state";
import { createSourceReaderActions } from "./source-reader-actions";
import { nextReaderNonce } from "./source-reader-target";

export interface AskSidebarOptions {
  restart?: boolean;
  nodeIds?: string[];
  quote?: string;
  conversationId?: string;
}

export interface OpenSourceOptions {
  reveal?: boolean;
}

export function createRightSidebarActions(
  state: SpaceState,
  placement: SpacePlacement,
  openDocumentEditor: (nodeId: string) => Promise<void>,
) {
  const readerActions = createSourceReaderActions(state);

  function requestAsk(scope: ConversationScope, options: AskSidebarOptions = {}) {
    if (!state.workbench.value.rightSidebar) throw new Error("Canvas context is unavailable");
    state.askScopeRequest.value = {
      scope,
      restart: options.restart ?? false,
      nodeIds: options.nodeIds ?? [],
      ...(options.quote ? { quote: options.quote } : {}),
      ...(options.conversationId ? { conversationId: options.conversationId } : {}),
      nonce: ++state.askScopeNonce.value,
    };
  }

  function clearAskScopeRequest() {
    state.askScopeRequest.value = undefined;
  }

  function setBackgroundPattern(pattern: CanvasBackgroundPattern | undefined) {
    state.backgroundPattern.value = pattern;
  }

  function openSource(target: KnowledgePeekTarget, options: OpenSourceOptions = {}) {
    if (!["canvas", "document"].includes(state.surface.value.kind)) {
      throw new Error("Source context is unavailable");
    }
    readerActions.openSourceReader({
      nodeId: target.nodeId,
      locator: target.locator,
      quote: target.text ?? target.locator.quote?.exact,
      nodeTitle: target.nodeTitle,
      pane: "read",
      autoplay: false,
    });
    if (state.surface.value.kind === "canvas" && options.reveal !== false) {
      placement.requestReveal([target.nodeId], "ensure-visible");
    }
  }

  function openKnowledgeHealth() {
    state.knowledgeHealthOpen.value = true;
  }

  async function openEditorAtSource(target: KnowledgePeekTarget) {
    const node = state.nodes.value.find((candidate) => candidate.id === target.nodeId);
    if (!node || !["note", "markdown"].includes(node.data.kind)) {
      throw new Error("Source is not editable in Knovum");
    }
    await openDocumentEditor(node.id);
    state.editorLocateRequest.value = {
      nodeId: node.id,
      locator: target.locator,
      nonce: nextReaderNonce(state.editorLocateRequest.value?.nonce),
    };
  }

  return {
    requestAsk,
    clearAskScopeRequest,
    openSource,
    ...readerActions,
    setBackgroundPattern,
    openKnowledgeHealth,
    openEditorAtSource,
  };
}
