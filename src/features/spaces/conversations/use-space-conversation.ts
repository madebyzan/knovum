import { computed, shallowRef, watch, type Ref } from "vue";

import type { TaskTarget } from "../../../shared/contracts/generated/ai/TaskTarget";
import type { Conversation } from "../../../shared/contracts/generated/spaces/Conversation";
import type { ConversationMessage } from "../../../shared/contracts/generated/spaces/ConversationMessage";
import { useRightSidebarTabStore } from "../session/right-sidebar-tab-store";
import { useSpaceStore } from "../session/space-store";
import { createConversationActions } from "./conversation-actions";
import { createConversationFilePicker } from "./conversation-file-reacquisition";
import { prepareBuiltinAgentRuntime } from "./conversation-ipc";
import { createConversationSelection } from "./conversation-selection";
import { createConversationSpaceCache } from "./conversation-space-cache";
import { useConversationAttachments } from "./use-conversation-attachments";
import { useConversationBranches } from "./use-conversation-branches";
import { useConversationDraftPersistence } from "./use-conversation-draft-persistence";
import { useConversationExtensions } from "./use-conversation-extensions";
import { useConversationMessagePages } from "./use-conversation-message-pages";
import { useConversationSpaceRestoration } from "./use-conversation-space-restoration";
import { useConversationTask } from "./use-conversation-task";
import { useImageCommentDraft } from "./use-image-comment-draft";
export function useSpaceConversation(spaceId: Ref<string | undefined>) {
  const store = useSpaceStore();
  const rightSidebarTabs = useRightSidebarTabStore();
  const forgetUnavailableConversation = (conversationId: string) =>
    rightSidebarTabs.forgetConversation(conversationId);
  const attachmentSession = useConversationAttachments();
  const conversations = shallowRef<Conversation[]>([]);
  const selectedSnapshot = shallowRef<Conversation>();
  const messages = shallowRef<ConversationMessage[]>([]);
  const selectedConversationId = shallowRef("");
  const extensionSession = useConversationExtensions(spaceId, selectedConversationId);
  const prompt = shallowRef("");
  const target = shallowRef<TaskTarget>();
  const conversationQuery = shallowRef("");
  const showingArchived = shallowRef(false);
  const selectedConversation = computed(() =>
    selectedConversationId.value ? selectedSnapshot.value : undefined,
  );
  const pages = useConversationMessagePages({
    spaceId,
    selectedConversationId,
    selectedConversation,
    messages,
  });
  const {
    session: draft,
    error: draftError,
    reacquireFileNames,
  } = useConversationDraftPersistence({
    spaceId,
    conversationId: selectedConversationId,
    prompt,
    attachments: attachmentSession.attachments,
    extensions: extensionSession.extensionSelection,
  });
  const chooseFiles = createConversationFilePicker({
    spaceId,
    conversationId: selectedConversationId,
    ownerEpoch: draft.ownerEpoch,
    attachments: attachmentSession.attachments,
    reacquireFileNames,
    choose: attachmentSession.chooseFiles,
  });
  const { refreshConversations, selectConversation, syncSelectedConversation } = createConversationSelection({
    spaceId,
    query: conversationQuery,
    showingArchived,
    conversations,
    selectedId: selectedConversationId,
    selectedSnapshot,
    messages,
    hasOlder: pages.hasOlder,
    rememberDraft: draft.remember,
    restoreDraft: draft.restore,
    clearBranches: () => (branchSession.branches.value = []),
    loadBranches: (conversationId) => branchSession.load(conversationId),
    onConversationUnavailable: forgetUnavailableConversation,
  });
  const branchSession = useConversationBranches({
    selected: selectedConversation,
    selectedId: selectedConversationId,
    get loading() {
      return task.loading;
    },
    refresh: refreshConversations,
    select: selectConversation,
  });
  useImageCommentDraft(spaceId, prompt, attachmentSession.addNodeAttachments);
  const task = useConversationTask({
    spaceId,
    selectedConversationId,
    conversation: selectedConversation,
    prompt,
    target,
    attachments: attachmentSession.attachments,
    extensions: extensionSession.extensionSelection,
    hasUnresolvedFileReferences: computed(() => reacquireFileNames.value.length > 0),
    visibleAttachments: attachmentSession.visibleAttachments,
    messages,
    ensureSpacePersisted: store.ensureActiveSpacePersisted,
    refresh: refreshConversations,
    select: selectConversation,
    moveDraft: draft.move,
    clearDraft: draft.clearSubmitted,
    restoreDraft: draft.restoreSubmitted,
  });
  const spaceCache = createConversationSpaceCache();
  const { error: restorationError } = useConversationSpaceRestoration({
    spaceId,
    captureSpace: (outgoingSpaceId) => {
      spaceCache.capture(outgoingSpaceId, {
        conversations: conversations.value,
        selectedConversationId: selectedConversationId.value,
        selectedSnapshot: selectedSnapshot.value,
        messages: messages.value,
        hasOlder: pages.hasOlder.value,
        branches: branchSession.branches.value,
        conversationQuery: conversationQuery.value,
        showingArchived: showingArchived.value,
      });
    },
    restoreCachedSpace: (incomingSpaceId) => {
      const cached = spaceCache.restore(incomingSpaceId);
      if (!cached) return false;
      conversations.value = [...cached.conversations];
      selectedConversationId.value = cached.selectedConversationId;
      selectedSnapshot.value = cached.selectedSnapshot;
      messages.value = [...cached.messages];
      pages.hasOlder.value = cached.hasOlder;
      branchSession.branches.value = [...cached.branches];
      conversationQuery.value = cached.conversationQuery;
      showingArchived.value = cached.showingArchived;
      return true;
    },
    reset: () => {
      conversations.value = [];
      selectedConversationId.value = "";
      selectedSnapshot.value = undefined;
      messages.value = [];
      pages.hasOlder.value = false;
      branchSession.branches.value = [];
      conversationQuery.value = "";
      showingArchived.value = false;
    },
    restoreDraft: (requestedSpace) => draft.restore(selectedConversationId.value, requestedSpace),
    refresh: refreshConversations,
    syncSelected: syncSelectedConversation,
    restoreTask: task.restoreForSpace,
  });
  watch(
    () => store.askScopeRequest,
    async (request) => {
      if (!request) return;
      store.clearAskScopeRequest();
      const requestedSpace = spaceId.value;
      if (request.conversationId) await selectConversation(request.conversationId);
      else if (request.restart) await selectConversation("");
      if (spaceId.value !== requestedSpace) return;
      if (request.scope === "selection") attachmentSession.addNodeAttachments(request.nodeIds);
      const quoted = request.quote?.trim().replace(/^/gmu, "> ");
      if (quoted)
        prompt.value = prompt.value.trim() ? `${prompt.value.trimEnd()}\n\n${quoted}\n\n` : `${quoted}\n\n`;
    },
    { immediate: true },
  );
  const conversationActions = createConversationActions({
    selected: selectedConversation,
    messages,
    loading: task.loading,
    prompt,
    refresh: refreshConversations,
    select: selectConversation,
    send: task.send,
    onConversationUnavailable: forgetUnavailableConversation,
  });
  return {
    ...extensionSession,
    conversations,
    messages,
    branches: branchSession.branches,
    ...task.activities,
    selectedConversationId,
    selectedConversation,
    prompt,
    draftError,
    restorationError,
    restoringDraft: draft.restoring,
    reacquireFileNames,
    target,
    activityRevision: task.activityRevision,
    activeRunId: task.activeRunId,
    activeConversationId: task.activeConversationId,
    visibleTaskState: task.visibleTaskState,
    visibleWaitReason: task.visibleWaitReason,
    canPause: task.canPause,
    loading: task.loading,
    loadingOlder: pages.loadingOlder,
    hasOlder: pages.hasOlder,
    visibleError: task.visibleError,
    visibleLive: task.visibleLive,
    ...attachmentSession,
    chooseFiles,
    discardFileReference: draft.discardFileReference,
    send: task.send,
    cancel: task.cancel,
    pause: task.pause,
    resume: task.resume,
    retryModel: task.retryModel,
    selectConversation,
    selectBranch: branchSession.selectBranch,
    conversationQuery,
    showingArchived,
    scrollTopByConversationId: pages.scrollTopByConversationId,
    rememberScroll: pages.rememberScroll,
    refreshConversations,
    loadOlder: pages.loadOlder,
    warmRuntime: () => {
      if (target.value?.type === "model") void prepareBuiltinAgentRuntime().catch(() => {});
    },
    ...conversationActions,
  };
}
