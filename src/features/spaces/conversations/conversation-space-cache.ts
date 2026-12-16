import type { Conversation } from "../../../shared/contracts/generated/spaces/Conversation";
import type { ConversationMessage } from "../../../shared/contracts/generated/spaces/ConversationMessage";
import { WORKSPACE_MEMORY_POLICY } from "../session/workspace-memory-policy";

export interface ConversationSpaceSnapshot {
  conversations: Conversation[];
  selectedConversationId: string;
  selectedSnapshot: Conversation | undefined;
  messages: ConversationMessage[];
  hasOlder: boolean;
  branches: string[];
  conversationQuery: string;
  showingArchived: boolean;
}

const DEFAULT_MAX_CACHED_SPACES = WORKSPACE_MEMORY_POLICY.maxConversationSpaces;

/**
 * Bounded LRU per-Space conversation snapshot cache so switching away from a Space and back
 * restores the active thread, messages, branch list, and filter state synchronously on Frame 0.
 */
export function createConversationSpaceCache(maxSpaces = DEFAULT_MAX_CACHED_SPACES) {
  const entries = new Map<string, ConversationSpaceSnapshot>();

  function capture(spaceId: string, snapshot: ConversationSpaceSnapshot) {
    if (!spaceId) return;
    entries.delete(spaceId);
    entries.set(spaceId, {
      conversations: [...snapshot.conversations],
      selectedConversationId: snapshot.selectedConversationId,
      selectedSnapshot: snapshot.selectedSnapshot,
      messages: [...snapshot.messages],
      hasOlder: snapshot.hasOlder,
      branches: [...snapshot.branches],
      conversationQuery: snapshot.conversationQuery,
      showingArchived: snapshot.showingArchived,
    });
    while (entries.size > maxSpaces) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  }

  function restore(spaceId: string): ConversationSpaceSnapshot | undefined {
    if (!spaceId) return undefined;
    const hit = entries.get(spaceId);
    if (!hit) return undefined;
    // Refresh recency on read so active Spaces stay hot in the LRU pool.
    entries.delete(spaceId);
    entries.set(spaceId, hit);
    return hit;
  }

  function evict(spaceId: string) {
    entries.delete(spaceId);
  }

  function clear() {
    entries.clear();
  }

  return { capture, restore, evict, clear };
}
