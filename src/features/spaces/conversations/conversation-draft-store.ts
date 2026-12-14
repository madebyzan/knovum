import { cloneDeep, isEqual } from "es-toolkit";
import pLimit from "p-limit";
import { defineStore } from "pinia";
import { shallowRef } from "vue";

import type { ConversationDraft } from "../../../shared/contracts/generated/spaces/ConversationDraft";
import type { StrictOmit } from "../../../shared/contracts/strict-omit";
import { useSpaceStore } from "../session/space-store";
import {
  loadConversationDraft,
  moveConversationDraft,
  removeConversationDraft,
  saveConversationDraft,
} from "./conversation-ipc";

export type ConversationComposerDraft = StrictOmit<ConversationDraft, "spaceId" | "conversationId">;

/** Composer drafts per Space; an unsaved Space keeps its drafts in memory until it is created. */
export const useConversationDraftStore = defineStore("spaces-conversation-drafts", () => {
  const spaces = useSpaceStore();
  const draftByConversationKey = shallowRef<Record<string, ConversationComposerDraft>>({});
  const persistedByConversationKey = new Map<string, ConversationComposerDraft | null>();
  const saveGenerationByConversationKey = new Map<string, number>();

  function isEmptyDraft(draft: ConversationComposerDraft): boolean {
    return (
      !draft.prompt &&
      draft.attachments.length === 0 &&
      draft.reacquireFileNames.length === 0 &&
      draft.extensions.pluginIds.length === 0 &&
      draft.extensions.skillIds.length === 0 &&
      draft.extensions.connections.length === 0
    );
  }
  // One in-flight write at a time; a rejection still settles its own caller and does not stall the queue.
  const serialize = pLimit(1);

  function advanceSaveGeneration(key: string) {
    const generation = (saveGenerationByConversationKey.get(key) ?? 0) + 1;
    saveGenerationByConversationKey.set(key, generation);
    return generation;
  }

  function read(spaceId: string, conversationId: string): ConversationComposerDraft | undefined {
    const draft = draftByConversationKey.value[`${spaceId}:${conversationId}`];
    return (
      draft && {
        prompt: draft.prompt,
        attachments: [...draft.attachments],
        extensions: cloneDeep(draft.extensions),
        reacquireFileNames: [...draft.reacquireFileNames],
      }
    );
  }

  function isStored(spaceId: string) {
    return spaces.spacePersistence(spaceId) === "persisted";
  }

  async function load(spaceId: string, conversationId: string) {
    if (!isStored(spaceId)) return read(spaceId, conversationId);
    const key = `${spaceId}:${conversationId}`;
    const persisted = await serialize(() => loadConversationDraft(spaceId, conversationId));
    if (!persisted) {
      persistedByConversationKey.set(key, null);
      return undefined;
    }
    const draft: ConversationComposerDraft = {
      prompt: persisted.prompt,
      attachments: persisted.attachments,
      extensions: persisted.extensions,
      reacquireFileNames: persisted.reacquireFileNames,
    };
    saveCached(spaceId, conversationId, draft);
    persistedByConversationKey.set(key, cloneDeep(draft));
    return read(spaceId, conversationId);
  }

  function saveCached(spaceId: string, conversationId: string, draft: ConversationComposerDraft) {
    draftByConversationKey.value = {
      ...draftByConversationKey.value,
      [`${spaceId}:${conversationId}`]: {
        prompt: draft.prompt,
        attachments: [...draft.attachments],
        extensions: cloneDeep(draft.extensions),
        reacquireFileNames: [...draft.reacquireFileNames],
      },
    };
  }

  async function save(spaceId: string, conversationId: string, draft: ConversationComposerDraft) {
    const key = `${spaceId}:${conversationId}`;
    if (persistedByConversationKey.has(key)) {
      const previous = persistedByConversationKey.get(key);
      if (previous === null && isEmptyDraft(draft)) return;
      if (previous !== null && isEqual(previous, draft)) return;
    }
    const generation = advanceSaveGeneration(key);
    saveCached(spaceId, conversationId, draft);
    const snapshot = read(spaceId, conversationId);
    if (!snapshot || !isStored(spaceId)) return;
    const persisted = await serialize(() =>
      saveConversationDraft({
        spaceId,
        conversationId,
        ...snapshot,
      }),
    );
    if (saveGenerationByConversationKey.get(key) !== generation) return;
    const settled: ConversationComposerDraft = {
      ...snapshot,
      attachments: persisted.attachments,
      reacquireFileNames: persisted.reacquireFileNames,
    };
    persistedByConversationKey.set(key, cloneDeep(settled));
    const current = read(spaceId, conversationId);
    if (current)
      saveCached(spaceId, conversationId, {
        ...current,
        attachments: persisted.attachments,
        reacquireFileNames: persisted.reacquireFileNames,
      });
  }

  async function move(spaceId: string, fromConversationId: string, toConversationId: string) {
    const fromKey = `${spaceId}:${fromConversationId}`;
    const toKey = `${spaceId}:${toConversationId}`;
    if (!draftByConversationKey.value[fromKey]) return;
    advanceSaveGeneration(fromKey);
    advanceSaveGeneration(toKey);
    await serialize(() => moveConversationDraft(spaceId, fromConversationId, toConversationId));
    const next = { ...draftByConversationKey.value };
    const draft = next[fromKey];
    if (!draft) return;
    delete next[fromKey];
    next[toKey] = draft;
    draftByConversationKey.value = next;
    if (persistedByConversationKey.has(fromKey)) {
      persistedByConversationKey.set(toKey, persistedByConversationKey.get(fromKey) ?? null);
      persistedByConversationKey.delete(fromKey);
    }
  }

  async function remove(spaceId: string, conversationId: string) {
    const key = `${spaceId}:${conversationId}`;
    advanceSaveGeneration(key);
    await serialize(() => removeConversationDraft(spaceId, conversationId));
    const next = { ...draftByConversationKey.value };
    delete next[key];
    draftByConversationKey.value = next;
    persistedByConversationKey.set(key, null);
  }

  return { read, load, save, move, remove };
});
