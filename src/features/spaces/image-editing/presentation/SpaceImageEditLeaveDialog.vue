<script setup lang="ts">
import { computed, toRef } from "vue";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { toast } from "../../../../shared/ui/toast";
import SpaceUnsavedChangesDialog from "../../session/presentation/SpaceUnsavedChangesDialog.vue";
import { useUnsavedSessionParticipant } from "../../session/use-unsaved-session-participant";
import { useImageEditSessionStore } from "../image-edit-session-store";

const session = useImageEditSessionStore();
const leave = useUnsavedSessionParticipant({
  active: computed(() => Boolean(session.active)),
  dirty: toRef(session, "dirty"),
  pendingWrite: {
    active: toRef(session, "applying"),
    settle: session.settleApply,
  },
  discard: session.cancel,
  leaveClean: session.cancel,
  save: async () => {
    try {
      await session.apply();
      return !session.dirty;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return false;
    }
  },
});
</script>

<template>
  <SpaceUnsavedChangesDialog
    :open="leave.dialogOpen.value"
    :saving="leave.saving.value || session.applying"
    :title="$t('spaces.media.imageEditor.unsaved.title')"
    :description="$t('spaces.media.imageEditor.unsaved.description')"
    @cancel="leave.cancel"
    @discard="leave.discard"
    @save="leave.save"
  />
</template>
