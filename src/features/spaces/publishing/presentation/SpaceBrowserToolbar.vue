<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  MonitorSmartphone,
  MoreHorizontal,
  RotateCw,
} from "@lucide/vue";
import { computed, ref, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { popupContextMenu } from "../../../../foundation/desktop/context-menu/popup";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";

const ZOOM_STEP = 0.1;

const props = defineProps<{
  url: string;
  loading: boolean;
  zoom: number;
  deviceBarOpen: boolean;
}>();

const emit = defineEmits<{
  navigate: [action: "back" | "forward" | "reload"];
  submitUrl: [rawUrl: string];
  toggleDeviceBar: [];
  toggleFindBar: [];
  openExternal: [];
  print: [];
  zoomChange: [zoom: number];
  copyUrl: [];
  clearData: [];
}>();

const { t } = useI18n();
const addressInput = useTemplateRef<HTMLInputElement>("addressInput");
const addressFocused = shallowRef(false);
const draftUrl = ref("");

function formatCompactUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./u, "");
    const path = parsed.pathname === "/" && !parsed.search ? "" : `${parsed.pathname}${parsed.search}`;
    return `${host}${path}`;
  } catch {
    return raw;
  }
}

watch(
  () => props.url,
  (url) => {
    if (!addressFocused.value) draftUrl.value = formatCompactUrl(url);
  },
  { immediate: true },
);

const zoomPercent = computed(() => Math.round(props.zoom * 100));

function handleFocus() {
  addressFocused.value = true;
  draftUrl.value = props.url;
  requestAnimationFrame(() => addressInput.value?.select());
}

function handleBlur() {
  addressFocused.value = false;
  draftUrl.value = formatCompactUrl(props.url);
}

function handleEscape() {
  draftUrl.value = formatCompactUrl(props.url);
  addressInput.value?.blur();
}

function handleSubmit() {
  const raw = draftUrl.value.trim();
  if (!raw) return;
  addressInput.value?.blur();
  emit("submitUrl", raw);
}

function stepZoom(delta: number) {
  emit("zoomChange", Math.round((props.zoom + delta) * 100) / 100);
}

function openMoreMenu(event: MouseEvent) {
  const button = event.currentTarget as HTMLElement | null;
  const rect = button?.getBoundingClientRect();
  const position = rect ? { x: Math.round(rect.left), y: Math.round(rect.bottom + 4) } : undefined;
  void popupContextMenu(
    [
      [
        {
          text: t("spaces.publishing.browser.findInPage"),
          accelerator: "$mod+F",
          action: () => emit("toggleFindBar"),
        },
        {
          text: t("spaces.publishing.browser.print"),
          action: () => emit("print"),
        },
      ],
      [
        {
          text: `${t("spaces.publishing.browser.zoom")} (${zoomPercent.value}%)`,
          items: [
            {
              text: `${t("spaces.publishing.browser.zoom")} +10%`,
              enabled: props.zoom < 2,
              action: () => stepZoom(ZOOM_STEP),
            },
            {
              text: `${t("spaces.publishing.browser.zoom")} -10%`,
              enabled: props.zoom > 0.5,
              action: () => stepZoom(-ZOOM_STEP),
            },
            {
              text: `${t("spaces.publishing.browser.zoomReset")} (100%)`,
              enabled: zoomPercent.value !== 100,
              action: () => emit("zoomChange", 1),
            },
          ],
        },
        {
          text: t("spaces.publishing.browser.deviceToolbar"),
          checked: props.deviceBarOpen,
          action: () => emit("toggleDeviceBar"),
        },
      ],
      [
        {
          text: t("spaces.publishing.browser.copyUrl"),
          action: () => emit("copyUrl"),
        },
        {
          text: t("spaces.publishing.browser.clearData"),
          action: () => emit("clearData"),
        },
      ],
    ],
    { position, scope: "EmbeddedBrowserToolbar" },
  );
}
</script>

<template>
  <div
    class="relative flex h-10 shrink-0 items-center gap-1 border-b border-stroke-divider bg-surface-panel px-2.5 select-none"
  >
    <div
      v-if="loading"
      aria-hidden="true"
      class="pointer-events-none absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-surface-accent-subtle"
    >
      <div class="browser-load-bar h-full w-2/5 rounded-full bg-surface-accent" />
    </div>

    <UiIconButton size="sm" :label="t('common.back')" tooltip @click="emit('navigate', 'back')">
      <ArrowLeft class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
    <UiIconButton
      size="sm"
      :label="t('spaces.publishing.browser.forward')"
      tooltip
      @click="emit('navigate', 'forward')"
    >
      <ArrowRight class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
    <UiIconButton
      size="sm"
      :label="t('spaces.publishing.browser.reload')"
      tooltip
      @click="emit('navigate', 'reload')"
    >
      <RotateCw class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>
    <UiIconButton
      size="sm"
      :label="t('spaces.publishing.browser.deviceToolbar')"
      :class="deviceBarOpen && 'bg-surface-accent-subtle text-fg-accent hover:bg-surface-accent-subtle'"
      tooltip
      @click="emit('toggleDeviceBar')"
    >
      <MonitorSmartphone class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>

    <form
      class="mx-0.5 flex h-7 min-w-0 flex-1 items-center rounded-full bg-surface-muted/70 px-3 transition-colors duration-120 focus-within:bg-surface-raised focus-within:ring-1 focus-within:ring-stroke-focus hover:bg-surface-control/70"
      @submit.prevent="handleSubmit"
    >
      <input
        ref="addressInput"
        v-model="draftUrl"
        type="text"
        autocomplete="off"
        spellcheck="false"
        :placeholder="t('spaces.publishing.browser.urlPlaceholder')"
        class="min-w-0 flex-1 truncate bg-transparent text-caption text-fg-primary outline-none placeholder:text-fg-tertiary"
        @focus="handleFocus"
        @blur="handleBlur"
        @keydown.escape.prevent="handleEscape"
      />
    </form>

    <UiIconButton
      size="sm"
      :label="t('spaces.publishing.browser.openExternal')"
      tooltip
      @click="emit('openExternal')"
    >
      <ExternalLink class="size-3.5" :stroke-width="1.6" />
    </UiIconButton>

    <UiIconButton size="sm" :label="t('common.more')" tooltip @click="openMoreMenu">
      <MoreHorizontal class="size-3.5" :stroke-width="1.65" />
    </UiIconButton>
  </div>
</template>

<style scoped>
.browser-load-bar {
  animation: browser-load-slide 1.2s var(--ease-standard) infinite;
}

@keyframes browser-load-slide {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(350%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .browser-load-bar {
    width: 100%;
    animation: none;
  }
}
</style>
