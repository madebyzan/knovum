import type { Ref } from "vue";

import type { Conversation } from "../../../shared/contracts/generated/spaces/Conversation";
import type { ConversationMessage } from "../../../shared/contracts/generated/spaces/ConversationMessage";
import { listConversations, listConversationMessages } from "./conversation-ipc";

interface ConversationSelectionInput {
  spaceId: Ref<string | undefined>;
  query: Ref<string>;
  showingArchived: Ref<boolean>;
  conversations: Ref<Conversation[]>;
  selectedId: Ref<string>;
  selectedSnapshot: Ref<Conversation | undefined>;
  messages: Ref<ConversationMessage[]>;
  hasOlder: Ref<boolean>;
  rememberDraft: () => Promise<void>;
  restoreDraft: (conversationId: string) => Promise<boolean>;
  clearBranches: () => void;
  loadBranches: (conversationId: string) => Promise<void>;
  onConversationUnavailable?: (conversationId: string) => void;
}

export interface ConversationSelectionOptions {
  /** Defaults to true; false when the current draft has already moved to the selected Conversation. */
  rememberDraft?: boolean;
  /** Branch accepted by the backend before the Conversation list knows about it. */
  branchId?: string;
}

export function createConversationSelection(input: ConversationSelectionInput) {
  async function reconcileSelectedConversation(loaded: readonly Conversation[], allowStaleReset: boolean) {
    const activeId = input.selectedId.value;
    if (!activeId) {
      input.selectedSnapshot.value = undefined;
      return;
    }
    const matched = loaded.find(({ id }) => id === activeId);
    if (matched) {
      input.selectedSnapshot.value = matched;
      return;
    }
    if (!allowStaleReset || input.selectedSnapshot.value?.id === activeId) return;
    // Stale conversation reference (e.g. deleted conversation restored from persisted tabs):
    // self-heal cleanly to an unsent conversation so draft persistence never targets a ghost ID.
    input.selectedId.value = "";
    input.selectedSnapshot.value = undefined;
    input.messages.value = [];
    input.clearBranches();
    input.hasOlder.value = false;
    input.onConversationUnavailable?.(activeId);
    await input.restoreDraft("");
  }

  async function refreshConversations() {
    const requestedSpaceId = input.spaceId.value;
    if (!requestedSpaceId) return;
    const requestedQuery = input.query.value;
    const requestedArchived = input.showingArchived.value;
    const loaded = await listConversations(requestedSpaceId, requestedQuery, requestedArchived);
    if (
      input.spaceId.value !== requestedSpaceId ||
      input.query.value !== requestedQuery ||
      input.showingArchived.value !== requestedArchived
    )
      return;
    input.conversations.value = loaded;
    await reconcileSelectedConversation(loaded, !requestedQuery && !requestedArchived);
  }

  async function loadSelection(conversationId: string, branchId: string) {
    const requestedSpaceId = input.spaceId.value;
    const [page] = await Promise.all([
      listConversationMessages(conversationId, branchId),
      input.loadBranches(conversationId),
    ]);
    if (input.selectedId.value !== conversationId || input.spaceId.value !== requestedSpaceId) return;
    input.messages.value = page;
    input.hasOlder.value = page.length === 100;
  }

  async function selectConversation(conversationId: string, options: ConversationSelectionOptions = {}) {
    if (options.rememberDraft !== false && input.selectedId.value !== conversationId) {
      await input.rememberDraft();
    }
    const conversation =
      input.conversations.value.find((item) => item.id === conversationId) ??
      (input.selectedId.value === conversationId ? input.selectedSnapshot.value : undefined);
    input.selectedId.value = conversationId;
    input.selectedSnapshot.value = conversation;
    await input.restoreDraft(conversationId);
    if (!conversationId) {
      input.messages.value = [];
      input.clearBranches();
      input.hasOlder.value = false;
      return;
    }
    const branchId = conversation?.branchId ?? options.branchId;
    if (branchId) await loadSelection(conversationId, branchId);
  }

  async function syncSelectedConversation() {
    const conversationId = input.selectedId.value;
    if (!conversationId) return;
    const conversation =
      input.conversations.value.find((item) => item.id === conversationId) ?? input.selectedSnapshot.value;
    if (!conversation?.branchId) return;
    await loadSelection(conversationId, conversation.branchId);
  }

  return { refreshConversations, selectConversation, syncSelectedConversation };
}
