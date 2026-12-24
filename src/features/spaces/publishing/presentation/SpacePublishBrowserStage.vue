<script setup lang="ts">
import { ArrowLeft, ArrowRight, ExternalLink, Plus, RotateCw, Search, Sparkles, X } from "@lucide/vue";
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import type { EmbeddedPublishBounds } from "../../../../shared/contracts/generated/spaces/EmbeddedPublishBounds";
import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { overlayScopeVisibleKey } from "../../../../shared/contracts/overlay-scope-visibility";
import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import SpaceContextHeader from "../../session/presentation/SpaceContextHeader.vue";
import { useSpaceStore } from "../../session/space-store";
import { SOCIAL_PLATFORM_CATALOG } from "../destinations/catalog";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import { usePublishBrowser } from "../use-publish-browser";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  active: boolean;
}>();

const { t } = useI18n();
const store = useSpaceStore();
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
    await nextTick();
    syncNativeBounds();
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}

async function submitUrl() {
  const raw = urlInput.value.trim();
  if (!raw) return;
  try {
    await nextTick();
    await browser.navigateActiveToUrl(raw, measureBounds());
    urlInput.value = browser.activeTab()?.url ?? raw;
    await nextTick();
    syncNativeBounds();
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}

async function handleFillActive() {
  try {
    const ok = await browser.fillActiveTab();
    if (ok) toast.success(t("spaces.publishing.browser.filledToast"));
  } catch (caught) {
    toast.error(getErrorMessage(caught));
  }
}

async function handleSelectTab(tabId: string | null) {
  await browser.selectTab(tabId, measureBounds());
  urlInput.value = browser.activeTab()?.url ?? "";
  await nextTick();
  syncNativeBounds();
}

async function handleCloseTab(tabId: string) {
  await browser.closeTab(tabId, measureBounds());
  urlInput.value = browser.activeTab()?.url ?? "";
  await nextTick();
  syncNativeBounds();
}

watch(
  () => store.publishBrowserIntent?.nonce,
  async () => {
    const intent = store.publishBrowserIntent;
    if (!intent || !props.active) return;
    await nextTick();
    if (intent.platformId) {
      await openPlatform(intent.platformId, intent.url);
    } else if (intent.url) {
      await browser.openTab({ url: intent.url }, measureBounds());
      urlInput.value = browser.activeTab()?.url ?? intent.url;
    }
    if (intent.autoFill) {
      setTimeout(() => void handleFillActive(), 1_600);
    }
  },
  { immediate: true },
);

watch(
  [shouldShowNativeWebview, () => browser.activeTabId.value],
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
    <SpaceContextHeader>
      <template #leading>
        <div class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1">
          <div
            v-for="tab in browser.tabs.value"
            :key="tab.id"
            class="group inline-flex h-(--knovum-control-height-sm) max-w-36 shrink-0 items-center gap-1 rounded-md px-2 text-caption transition-colors duration-120"
            :class="
              browser.activeTabId.value === tab.id
                ? 'bg-surface-raised font-medium text-fg-primary shadow-control'
                : 'text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary'
            "
          >
            <button
              type="button"
              class="min-w-0 flex-1 truncate text-left"
              @click="void handleSelectTab(tab.id)"
            >
              {{ tab.title }}
            </button>
            <button
              type="button"
              class="rounded p-0.5 text-fg-tertiary opacity-70 hover:bg-surface-control hover:text-fg-primary hover:opacity-100"
              :aria-label="t('common.close')"
              @click.stop="void handleCloseTab(tab.id)"
            >
              <X class="size-3" />
            </button>
          </div>
          <UiIconButton
            size="sm"
            :label="t('spaces.publishing.browser.newTab')"
            tooltip
            @click="void handleSelectTab(null)"
          >
            <Plus class="size-3.5" />
          </UiIconButton>
        </div>
      </template>
    </SpaceContextHeader>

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
        <input
          v-model="urlInput"
          type="text"
          class="h-7 w-full rounded-full border border-stroke-divider bg-surface-raised px-3 text-caption text-fg-primary outline-none focus:border-stroke-focus"
          :placeholder="t('spaces.publishing.browser.urlPlaceholder')"
        />
      </form>

      <UiButton
        v-if="browser.lastFillSnapshot.value"
        size="sm"
        variant="primary"
        :disabled="browser.filling.value"
        class="shrink-0 rounded-full px-2.5"
        @click="void handleFillActive()"
      >
        <Sparkles class="size-3" />
        <span>{{ t("spaces.publishing.browser.fillDraft") }}</span>
      </UiButton>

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
            class="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-tertiary"
          />
          <input
            v-model="urlInput"
            type="text"
            class="h-10 w-full rounded-full border border-stroke-default bg-surface-raised pr-4 pl-10 text-body text-fg-primary shadow-control transition-colors outline-none focus:border-stroke-focus"
            :placeholder="t('spaces.publishing.browser.urlPlaceholder')"
          />
        </form>

        <div class="mt-7">
          <p class="mb-2.5 text-caption-sm font-medium text-fg-tertiary">
            {{ t("spaces.publishing.browser.openPlatform") }}
          </p>
          <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <button
              v-for="spec in allPlatforms"
              :key="spec.id"
              type="button"
              class="group flex flex-col items-start gap-2.5 rounded-xl border border-stroke-divider/60 bg-surface-muted/70 p-3.5 text-left transition-all duration-150 ease-standard hover:border-stroke-default hover:bg-surface-raised hover:shadow-control active:scale-[0.98]"
              @click="void openPlatform(spec.id)"
            >
              <SpacePublishPlatformMark
                :platform-id="spec.id"
                class="size-4.5 text-fg-secondary transition-colors group-hover:text-fg-primary"
              />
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
