<script setup lang="ts">
import { useQuery } from "@tanstack/vue-query";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { SpeechMediaSource } from "../../../../shared/contracts/generated/spaces/SpeechMediaSource";
import type { SpeechSourceSeparationPublication } from "../../../../shared/contracts/generated/spaces/SpeechSourceSeparationPublication";
import type { VideoDubbingOutputConfig } from "../../../../shared/contracts/generated/spaces/VideoDubbingOutputConfig";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiSelect from "../../../../shared/ui/UiSelect.vue";
import { resourcePublicationQueryKey } from "../../runs/resource-publication-query";
import { listSourceSeparations } from "../source-separation-ipc";
import { useSpeechMediaSources } from "../use-speech-media-sources";
import { usesAutoVideoBackground } from "../video-background-selection";

const props = defineProps<{ spaceId: string; config: VideoDubbingOutputConfig; disabled: boolean }>();
const emit = defineEmits<{
  background: [source: SpeechMediaSource | null];
  separated: [publication: SpeechSourceSeparationPublication];
}>();
const { t } = useI18n();
const { backgrounds } = useSpeechMediaSources();
const separations = useQuery({
  queryKey: computed(() => [
    ...resourcePublicationQueryKey(props.spaceId),
    "source-separations",
    props.config.video,
  ]),
  queryFn: () => listSourceSeparations(props.spaceId, props.config.video),
});
const value = computed(() => {
  if (props.config.backgroundSeparation)
    return `separation:${props.config.backgroundSeparation.separationId}`;
  if (usesAutoVideoBackground(props.config)) return "auto";
  const current = props.config.background;
  if (!current) return "mute";
  return (
    backgrounds.value.find(
      ({ source }) =>
        source.assetPath === current.assetPath && source.sourceRevision === current.sourceRevision,
    )?.id ?? "current-background"
  );
});
const options = computed(() => {
  const choices = [
    { value: "auto", label: t("spaces.speech.videoDubbing.keepOriginalBackground") },
    { value: "mute", label: t("spaces.speech.videoDubbing.muteOriginal") },
    ...backgrounds.value.map(({ id, name }) => ({ value: id, label: name })),
    ...(separations.data.value ?? []).map((publication, index) => ({
      value: `separation:${publication.separationId}`,
      label: `${t("spaces.speech.separation.background")} · ${index + 1}`,
    })),
  ];
  if (!choices.some((choice) => choice.value === value.value)) {
    choices.push({
      value: value.value,
      label: t(
        props.config.backgroundSeparation
          ? "spaces.speech.separation.background"
          : "spaces.speech.videoDubbing.currentBackground",
      ),
    });
  }
  return choices;
});
function select(selected: string) {
  if (selected === value.value) return;
  const separation = separations.data.value?.find(
    (publication) => `separation:${publication.separationId}` === selected,
  );
  if (separation) emit("separated", separation);
  else if (selected === "auto") emit("background", { ...props.config.video });
  else
    emit(
      "background",
      selected === "mute" ? null : backgrounds.value.find(({ id }) => id === selected)!.source,
    );
}
</script>

<template>
  <UiSelect
    :model-value="value"
    size="sm"
    :label="t('spaces.speech.videoDubbing.backgroundAudio')"
    :options
    :disabled
    @update:model-value="select"
  />
  <div
    v-if="separations.error.value"
    role="alert"
    class="flex items-center gap-2 text-caption text-fg-danger"
  >
    <span>{{ separations.error.value.message }}</span>
    <UiButton size="sm" :disabled="separations.isFetching.value" @click="separations.refetch()">
      {{ t("common.retry") }}
    </UiButton>
  </div>
</template>
