import { onMounted, onUnmounted, shallowRef, toValue, type MaybeRefOrGetter } from "vue";

import { ApplicationLeaveCancelled } from "../../../shared/contracts/application-leave";
import { registerSpaceSessionParticipant } from "./session-participants";

export interface UnsavedSessionPendingWrite {
  /** True while an in-flight write must settle before leave protection evaluates `dirty`. */
  active: MaybeRefOrGetter<boolean>;
  /** Waits for the in-flight write to finish. */
  settle: () => Promise<void>;
}

interface UnsavedSessionParticipantOptions {
  /** True while an interactive session is active even if clean, so leaving still runs `leaveClean`. */
  active?: MaybeRefOrGetter<boolean>;
  dirty: MaybeRefOrGetter<boolean>;
  /** An in-flight write that must settle before leaving, paired with its reactive active signal. */
  pendingWrite?: UnsavedSessionPendingWrite;
  save: () => Promise<boolean>;
  discard?: () => void;
  leaveClean?: () => void;
}

export function useUnsavedSessionParticipant(options: UnsavedSessionParticipantOptions) {
  const dialogOpen = shallowRef(false);
  const saving = shallowRef(false);
  let resolveDecision: ((decision: "leave" | "discard" | "cancel") => void) | undefined;
  let deferredCleanup: (() => void) | undefined;
  let pending: Promise<void> | undefined;

  async function prepareLeave() {
    deferredCleanup = undefined;
    await options.pendingWrite?.settle();
    if (!toValue(options.dirty)) {
      deferredCleanup = options.leaveClean;
      return;
    }
    if (pending) return pending;
    dialogOpen.value = true;
    pending = new Promise<"leave" | "discard" | "cancel">((resolve) => (resolveDecision = resolve)).then(
      (decision) => {
        if (decision === "cancel") throw new ApplicationLeaveCancelled();
        if (decision === "discard") deferredCleanup = options.discard;
        return undefined;
      },
    );
    const clearPending = () => {
      pending = undefined;
      resolveDecision = undefined;
    };
    void pending.then(clearPending, clearPending);
    return pending;
  }

  function finalizeLeave() {
    const cleanup = deferredCleanup;
    deferredCleanup = undefined;
    cleanup?.();
  }

  async function requestLeave() {
    await prepareLeave();
    finalizeLeave();
  }

  function finish(decision: "leave" | "discard" | "cancel") {
    dialogOpen.value = false;
    resolveDecision?.(decision);
  }

  async function save() {
    if (saving.value) return;
    saving.value = true;
    try {
      if (await options.save()) finish("leave");
    } finally {
      saving.value = false;
    }
  }

  let unregister: (() => void) | undefined;
  onMounted(() => {
    unregister = registerSpaceSessionParticipant({
      commit: prepareLeave,
      finalize: finalizeLeave,
      interactiveLeave: true,
      needsCommit: () =>
        Boolean(
          toValue(options.dirty) ||
          toValue(options.active) ||
          toValue(options.pendingWrite?.active) ||
          pending,
        ),
    });
  });
  onUnmounted(() => {
    unregister?.();
    if (pending) finish("cancel");
  });

  return {
    dialogOpen,
    saving,
    requestLeave,
    cancel: () => finish("cancel"),
    discard: () => finish("discard"),
    save,
  };
}
