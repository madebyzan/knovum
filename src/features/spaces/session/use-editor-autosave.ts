import { useDebounceFn } from "@vueuse/core";
import {
  computed,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type Ref,
  type WatchSource,
} from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { toast } from "../../../shared/ui/toast";
import { registerSpaceSessionParticipant } from "./session-participants";
import type { SpaceEditorTab } from "./workbench-tab";

export type EditorSaveStatus = "saving" | "unsaved" | "saved";

interface EditorAutosaveOptions {
  tab: SpaceEditorTab;
  active: MaybeRefOrGetter<boolean>;
  /** Whether the session holds work its node does not store yet. */
  dirty: MaybeRefOrGetter<boolean>;
  /** Owned by the session, which ignores outside changes to its node while a write is in flight. */
  saving: Ref<boolean>;
  error: MaybeRefOrGetter<"missing" | "conflict" | undefined>;
  /** Edits that schedule the next write. */
  edits: WatchSource[];
  /** Stores the session's current work once; rejects when it could not be stored. */
  write(): Promise<void>;
  suspend?(): void;
  resume?(): void;
}

/**
 * The save model of every tab editor: work is stored by itself a moment after the last edit, and
 * switching away flushes remaining edits in the background while closing a tab or window awaits
 * completion. The person never decides whether to keep an edit — undo is how an edit is taken back
 * — so explicit actions in an editor only make things (an export, a render), never persist work.
 */
export function useEditorAutosave(options: EditorAutosaveOptions) {
  const { t } = useI18n();
  const failed = shallowRef(false);
  const suspended = shallowRef(false);
  let pending: Promise<void> | undefined;

  function persist(): Promise<void> {
    if (pending) return pending.then(() => (toValue(options.dirty) ? persist() : undefined));
    if (!toValue(options.dirty)) return Promise.resolve();
    const error = toValue(options.error);
    if (error) return Promise.reject(new Error(t(`spaces.editor.tabs.${error}`)));
    options.saving.value = true;
    failed.value = false;
    pending = options
      .write()
      .catch((caught: unknown) => {
        failed.value = true;
        throw caught;
      })
      .finally(() => {
        options.saving.value = false;
        pending = undefined;
      });
    return pending;
  }

  const autosave = useDebounceFn(() => {
    void persist().catch((error: unknown) => toast.error(getErrorMessage(error)));
  }, 1000);
  watch(options.edits, () => {
    if (toValue(options.active)) autosave();
  });
  watch(
    () => toValue(options.active),
    (visible) => {
      if (!visible) {
        autosave.cancel();
        if (toValue(options.dirty)) {
          void persist().catch((error: unknown) => toast.error(getErrorMessage(error)));
        }
      } else if (toValue(options.dirty)) {
        autosave();
      }
    },
  );

  const detach = registerSpaceSessionParticipant({
    editorOwner: { spaceId: options.tab.spaceId, tabId: options.tab.id },
    needsCommit: () => Boolean(toValue(options.dirty) || pending),
    commit: async () => {
      do {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Drain edits admitted during the preceding write before leaving.
        await persist();
      } while (toValue(options.dirty));
    },
    suspend: () => {
      suspended.value = true;
      autosave.cancel();
      options.suspend?.();
    },
    resume: () => {
      suspended.value = false;
      options.resume?.();
    },
  });
  onScopeDispose(() => {
    detach();
    autosave.cancel();
  });

  return {
    persist,
    suspended,
    status: computed<EditorSaveStatus>(() =>
      options.saving.value ? "saving" : toValue(options.dirty) || failed.value ? "unsaved" : "saved",
    ),
  };
}
