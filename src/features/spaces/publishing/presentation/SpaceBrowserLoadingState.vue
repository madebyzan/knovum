<script setup lang="ts">
import { ExternalLink, Globe, RotateCw } from "@lucide/vue";
import { useTimeoutFn } from "@vueuse/core";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import { browserTabLabelFromUrl } from "../browser-url";

const REVEAL_STATUS_MS = 260;
const SLOW_LOAD_MS = 5000;

const props = defineProps<{
  url: string;
  navSeq: number;
  faviconUrl?: string | undefined;
}>();

const emit = defineEmits<{
  reload: [];
  openExternal: [];
}>();

const { t } = useI18n();
const faviconFailed = shallowRef(false);
const statusVisible = shallowRef(false);
const slowLoad = shallowRef(false);
const hostLabel = computed(() => browserTabLabelFromUrl(props.url));

const revealTimer = useTimeoutFn(
  () => {
    statusVisible.value = true;
  },
  REVEAL_STATUS_MS,
  { immediate: false },
);

const slowTimer = useTimeoutFn(
  () => {
    slowLoad.value = true;
  },
  SLOW_LOAD_MS,
  { immediate: false },
);

watch(
  [() => props.url, () => props.navSeq],
  () => {
    faviconFailed.value = false;
    statusVisible.value = false;
    slowLoad.value = false;
    revealTimer.stop();
    slowTimer.stop();
    revealTimer.start();
    slowTimer.start();
  },
  { immediate: true },
);
</script>

<template>
  <div
    class="flex h-full w-full flex-col items-center justify-center bg-surface-canvas px-6 text-center select-none"
  >
    <Transition name="stage-fade">
      <div v-if="statusVisible" class="flex max-w-xs flex-col items-center">
        <div
          class="grid size-10 place-items-center rounded-xl bg-surface-raised shadow-xs ring-1 ring-stroke-divider"
        >
          <img
            v-if="faviconUrl && !faviconFailed"
            :src="faviconUrl"
            alt=""
            class="size-5 rounded-sm object-contain"
            @error="faviconFailed = true"
          />
          <Globe v-else class="size-4.5 text-fg-tertiary" :stroke-width="1.6" />
        </div>

        <p class="mt-3 max-w-64 truncate text-label font-medium text-fg-primary">
          {{ hostLabel }}
        </p>
        <p class="mt-1 text-caption-sm text-fg-tertiary">
          {{ t("spaces.publishing.browser.connecting") }}
        </p>

        <Transition name="stage-fade">
          <div v-if="slowLoad" class="mt-5 flex flex-col items-center gap-3">
            <p class="text-caption-sm text-fg-tertiary">
              {{ t("spaces.publishing.browser.slowLoadHint") }}
            </p>
            <div class="flex items-center gap-2">
              <UiButton size="sm" variant="secondary" @click="emit('reload')">
                <RotateCw class="size-3.5" :stroke-width="1.65" />
                <span>{{ t("spaces.publishing.browser.reload") }}</span>
              </UiButton>
              <UiButton size="sm" variant="ghost" @click="emit('openExternal')">
                <ExternalLink class="size-3.5" :stroke-width="1.65" />
                <span>{{ t("spaces.publishing.browser.openExternal") }}</span>
              </UiButton>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.stage-fade-enter-active {
  transition: opacity 180ms var(--ease-standard);
}

.stage-fade-enter-from {
  opacity: 0;
}
</style>
