<script setup lang="ts">
import { ArrowLeft, ArrowRight, ExternalLink, RotateCw, Search } from "@lucide/vue";
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { EmbeddedPublishBounds } from "../../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import { SOCIAL_PLATFORM_CATALOG } from "../destinations/catalog";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import { usePublishBrowser } from "../use-publish-browser";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  active: boolean;
}>();

const emit = defineEmits<{ openChat: [] }>();

const { t } = useI18n();
const browser = usePublishBrowser();
const scopeVisible = inject(overlayScopeVisibleKey, undefined);
const viewportRef = useTemplateRef<HTMLDivElement>("viewportRef");
const urlInput = ref("");

const allPlatforms = SOCIAL_PLATFORM_CATALOG;
const currentTab = computed(() => browser.activeTab());
const shouldShowNativeWebview = computed(
  () => props.active && Boolean(currentTab.value) && scopeVisible?.value !== false,
);

function measureBounds(): EmbeddedPublishBounds {
  const el = viewportRef.value;
  if (!el) return { x: 0, y: 0, width: 1, height: 1 };
  const rect = el.getBoundingClientRect();
  return {
    x: Math.round(rect.left),
    y: Math.round(rect.top),
    width: Math.max(1, Math.round(rect.width)),
    height: Math.max(1, Math.round(rect.height)),
  };
}

let resizeObserver: ResizeObserver | undefined;

function syncNativeBounds() {
  const bounds = measureBounds();
  const visible = shouldShowNativeWebview.value && bounds.width > 10 && bounds.height > 10;
  void browser.syncActiveBounds(bounds, visible);
}

async function openPlatform(platformId: SocialPlatformId, customUrl?: string) {
  try {
    await nextTick();
    await browser.openPlatformTab(
      platformId,
      t(PUBLISH_PLATFORM_LABEL_KEYS[platformId]),
      measureBounds(),
      customUrl,
    );
    urlInput.value = browser.activeTab()?.url ?? "";
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}

function openNewChat() {
  emit("openChat");
}

async function submitUrl() {
  const raw = urlInput.value.trim();
  if (!raw) return;
  try {
    await nextTick();
    await browser.navigateActiveToUrl(raw, measureBounds());
    urlInput.value = browser.activeTab()?.url ?? raw;
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}

watch(
  () => browser.activeTabId.value,
  async (tabId) => {
    await nextTick();
    if (tabId && shouldShowNativeWebview.value) {
      await browser.selectTab(tabId, measureBounds());
    }
    syncNativeBounds();
  },
);

watch(
  shouldShowNativeWebview,
  async () => {
    await nextTick();
    syncNativeBounds();
  },
  { immediate: true },
);

watch(currentTab, (tab) => {
  urlInput.value = tab?.url ?? "";
});

onMounted(() => {
  resizeObserver = new ResizeObserver(syncNativeBounds);
  if (viewportRef.value) resizeObserver.observe(viewportRef.value);
  window.addEventListener("resize", syncNativeBounds);
  syncNativeBounds();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  window.removeEventListener("resize", syncNativeBounds);
  void browser.hideAllTabs({ x: 0, y: 0, width: 1, height: 1 });
});
</script>

<template>
  <section class="flex h-full min-h-0 flex-col bg-surface-canvas">
    <div
      v-if="currentTab"
      class="flex h-10 shrink-0 items-center gap-1.5 border-b border-stroke-divider bg-surface-panel px-2.5"
    >
      <UiIconButton size="sm" :label="t('common.back')" @click="void browser.navigateActive('back')">
        <ArrowLeft class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        :label="t('spaces.publishing.browser.forward')"
        @click="void browser.navigateActive('forward')"
      >
        <ArrowRight class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        :label="t('spaces.publishing.browser.reload')"
        @click="void browser.navigateActive('reload')"
      >
        <RotateCw class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>

      <form class="min-w-0 flex-1" @submit.prevent="void submitUrl()">
        <UiInput
          v-model="urlInput"
          size="sm"
          class="rounded-full bg-surface-raised px-3"
          :placeholder="t('spaces.publishing.browser.urlPlaceholder')"
        />
      </form>

      <UiIconButton
        size="sm"
        :label="t('spaces.publishing.browser.openExternal')"
        tooltip
        @click="void browser.openActiveInExternalBrowser()"
      >
        <ExternalLink class="size-3.5" :stroke-width="1.55" />
      </UiIconButton>
    </div>

    <div ref="viewportRef" class="relative min-h-0 flex-1 overflow-y-auto bg-surface-canvas">
      <div v-if="!currentTab" class="mx-auto flex h-full max-w-md flex-col justify-center px-6 py-10">
        <form class="relative" @submit.prevent="void submitUrl()">
          <Search
            class="pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2 text-fg-tertiary"
          />
          <UiInput
            v-model="urlInput"
            class="h-10 rounded-full bg-surface-raised pr-4 pl-10 text-body shadow-control"
            :placeholder="t('spaces.publishing.browser.urlPlaceholder')"
          />
        </form>

        <div class="mt-7">
          <p class="mb-2.5 text-caption-sm font-medium text-fg-tertiary">
            {{ t("spaces.publishing.browser.openPlatform") }}
          </p>
          <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <button
              type="button"
              class="group flex flex-col items-start gap-2.5 rounded-xl border border-stroke-divider/60 bg-surface-muted/70 p-3.5 text-left transition-colors duration-150 ease-standard hover:border-stroke-default hover:bg-surface-raised hover:shadow-control"
              @click="openNewChat"
            >
              <UiKnovumAiIcon
                class="size-4.5 text-fg-secondary transition-colors group-hover:text-fg-primary"
              />
              <span class="w-full truncate text-caption font-medium text-fg-primary">
                {{ t("spaces.conversation.conversations.create") }}
              </span>
            </button>

            <button
              v-for="spec in allPlatforms"
              :key="spec.id"
              type="button"
              class="group flex flex-col items-start gap-2.5 rounded-xl border border-stroke-divider/60 bg-surface-muted/70 p-3.5 text-left transition-colors duration-150 ease-standard hover:border-stroke-default hover:bg-surface-raised hover:shadow-control"
              @click="void openPlatform(spec.id)"
            >
              <SpacePublishPlatformMark :platform-id="spec.id" class="size-4.5" />
              <span class="w-full truncate text-caption font-medium text-fg-primary">
                {{ t(PUBLISH_PLATFORM_LABEL_KEYS[spec.id]) }}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
