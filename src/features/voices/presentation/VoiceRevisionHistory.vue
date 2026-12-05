<script setup lang="ts">
import { computed, shallowRef, watch, type DeepReadonly } from "vue";
import { useI18n } from "vue-i18n";

import { LABEL_BY_VOICE_ENGINE } from "../../../foundation/voices/voice-options";
import type { VoiceProfileHistory } from "../../../shared/contracts/generated/spaces/VoiceProfileHistory";
import UiSelect from "../../../shared/ui/UiSelect.vue";
import VoiceAudition from "./VoiceAudition.vue";

const props = defineProps<{ profile: DeepReadonly<VoiceProfileHistory>; disabled: boolean }>();
const emit = defineEmits<{ dirty: [value: boolean] }>();
const { t } = useI18n();
const selected = shallowRef(props.profile.activeRevisionId);
watch(
  () => props.profile.activeRevisionId,
  (id) => {
    selected.value = id;
  },
);
const options = computed(() =>
  props.profile.revisions.map((revision) => ({
    value: revision.id,
    label: `v${revision.revision} · ${revision.language} · ${LABEL_BY_VOICE_ENGINE[revision.engineId]} · ${revision.speed}×`,
  })),
);
</script>

<template>
  <section class="space-y-3">
    <div v-if="profile.revisions.length > 1" class="space-y-1">
      <h3 class="text-caption font-medium text-fg-secondary">
        {{ t("spaces.speech.voice.history") }} ({{ profile.revisions.length }})
      </h3>
      <UiSelect v-model="selected" size="sm" :label="t('spaces.speech.voice.history')" :options :disabled />
    </div>
    <VoiceAudition
      :source="{ kind: 'revision', revisionId: selected }"
      :disabled
      @dirty="emit('dirty', $event)"
    />
  </section>
</template>
