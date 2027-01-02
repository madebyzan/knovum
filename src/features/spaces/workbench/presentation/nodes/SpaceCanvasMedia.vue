<script setup lang="ts">
import { storeToRefs } from "pinia";
import { computed, nextTick, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../../foundation/errors/error-format";
import type { SpaceMediaPlaybackState } from "../../../../../foundation/media/playback";
import { toast } from "../../../../../shared/ui/toast";
import { nodePayloadWork } from "../../../canvas/host/presentation/nodes/canvas-node-work";
import SpaceCanvasProcessingState from "../../../canvas/host/presentation/nodes/SpaceCanvasProcessingState.vue";
import SpaceMediaPlayer from "../../../media/presentation/SpaceMediaPlayer.vue";
import type { SpaceMediaPayload } from "../../../model/nodes/capabilities";
import { getCanvasEditorSession } from "../../../session/canvas/editor-session";
import { useSpaceStore } from "../../../session/space-store";
import { useCanvasSpaceContext } from "../canvas-space-context";

const props = withDefaults(defineProps<{ id: string; data: SpaceMediaPayload; interactive?: boolean }>(), {
  interactive: false,
});
const store = useSpaceStore();
const canvasSpace = useCanvasSpaceContext();
const { t } = useI18n();
const { mediaSeekRequest, mediaToggleRequest } = storeToRefs(store);
const player = useTemplateRef<InstanceType<typeof SpaceMediaPlayer>>("player");
const work = computed(() => nodePayloadWork(props.data));

watch([() => props.interactive, () => canvasSpace.active.value], ([interactive, active]) => {
  if (!interactive || !active) player.value?.unload();
});

function handlePlayback(state: SpaceMediaPlaybackState) {
  if (!canvasSpace.active.value) return;
  store.updateMediaPlayback(props.id, state);
  if (state.playing && !props.interactive) {
    getCanvasEditorSession().selectNodes([props.id]);
  }
}

watch(
  [mediaToggleRequest, player, () => canvasSpace.active.value],
  ([request]) => void consumeToggleRequest(request),
  { immediate: true, flush: "post" },
);
watch(
  [mediaSeekRequest, player, () => canvasSpace.active.value],
  ([request]) => void consumeSeekRequest(request),
  { immediate: true, flush: "post" },
);

async function consumeToggleRequest(request: typeof mediaToggleRequest.value) {
  if (!canvasSpace.active.value || !request || request.id !== props.id || !player.value) return;
  await nextTick();
  if (!canvasSpace.active.value || !player.value) return;
  try {
    await player.value.togglePlayback();
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    store.consumeMediaToggle(request.nonce);
  }
}

async function consumeSeekRequest(request: typeof mediaSeekRequest.value) {
  if (!canvasSpace.active.value || !request || request.id !== props.id || !player.value) return;
  await nextTick();
  if (!canvasSpace.active.value || !player.value) return;
  try {
    await player.value.seekTo(request.positionMs);
  } catch (error) {
    toast.error(getErrorMessage(error));
  } finally {
    store.consumeMediaSeek(request.nonce);
  }
}
</script>

<template>
  <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
    <SpaceMediaPlayer
      v-if="work?.surface !== 'content'"
      ref="player"
      :data="data"
      :interactive="interactive"
      @playback="handlePlayback"
      @unload="store.clearMediaPlayback(id)"
      @playback-error="toast.error($event)"
    />
    <Transition
      leave-active-class="transition-opacity duration-220 motion-reduce:transition-none"
      leave-to-class="opacity-0"
    >
      <SpaceCanvasProcessingState
        v-if="work?.surface === 'content'"
        class="absolute inset-0"
        :node-id="id"
        :label="t(work.labelKey)"
        :phase="work.phase"
      />
    </Transition>
  </div>
</template>
