<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  CornerDownLeft,
  Ellipsis,
  Globe,
  Link2,
  LockKeyhole,
  MonitorSmartphone,
  RotateCw,
  Search,
  X,
} from "@lucide/vue";
import { computed, ref, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { EmbeddedPublishBrowserUserAgent } from "../../../../shared/contracts/generated/spaces/EmbeddedPublishBrowserUserAgent";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { formatCompactBrowserUrl, looksLikeBrowserUrl, normalizeBrowserInput } from "../browser-url";
import { openBrowserToolbarMenu } from "./browser-toolbar-menu";
import SpaceBrowserProgressBar from "./SpaceBrowserProgressBar.vue";

const props = defineProps<{
  url: string;
  loading: boolean;
  zoom: number;
  deviceBarOpen: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  userAgent: EmbeddedPublishBrowserUserAgent;
}>();

const emit = defineEmits<{
  navigate: [action: "back" | "forward" | "reload" | "stop"];
  submitUrl: [rawUrl: string];
  toggleDeviceBar: [];
  toggleUserAgent: [];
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
let restoreUrlOnBlur = true;

watch(
  () => props.url,
  (url) => {
    if (!addressFocused.value) draftUrl.value = formatCompactBrowserUrl(url);
  },
  { immediate: true },
);

const isSecure = computed(() => props.url.startsWith("https://"));
const showSearchIcon = computed(
  () => addressFocused.value && Boolean(draftUrl.value.trim()) && !looksLikeBrowserUrl(draftUrl.value),
);
const zoomPercent = computed(() => Math.round(props.zoom * 100));
const hasCustomZoom = computed(() => zoomPercent.value !== 100);

function focusAddressBar() {
  addressInput.value?.focus();
}

function handleFocus() {
  addressFocused.value = true;
  draftUrl.value = props.url;
  requestAnimationFrame(() => addressInput.value?.select());
}

function handleBlur() {
  addressFocused.value = false;
  if (!restoreUrlOnBlur) {
    restoreUrlOnBlur = true;
    return;
  }
  draftUrl.value = formatCompactBrowserUrl(props.url);
}

function handleEscape() {
  draftUrl.value = formatCompactBrowserUrl(props.url);
  addressInput.value?.blur();
}

function submitAddress() {
  const raw = draftUrl.value.trim();
  if (!raw) {
    handleEscape();
    return;
  }
  const normalized = normalizeBrowserInput(raw);
  restoreUrlOnBlur = false;
  addressFocused.value = false;
  draftUrl.value = formatCompactBrowserUrl(normalized || props.url);
  emit("submitUrl", raw);
  addressInput.value?.blur();
}

function handleEnter(event: KeyboardEvent) {
  if (event.isComposing) return;
  event.preventDefault();
  submitAddress();
}

function openMoreMenu(event: MouseEvent) {
  openBrowserToolbarMenu({
    event,
    zoom: props.zoom,
    deviceBarOpen: props.deviceBarOpen,
    userAgent: props.userAgent,
    t,
    onFind: () => emit("toggleFindBar"),
    onReload: () => emit("navigate", "reload"),
    onPrint: () => emit("print"),
    onZoomChange: (zoom) => emit("zoomChange", zoom),
    onToggleDeviceBar: () => emit("toggleDeviceBar"),
    onToggleUserAgent: () => emit("toggleUserAgent"),
    onOpenExternal: () => emit("openExternal"),
    onCopyUrl: () => emit("copyUrl"),
    onClearData: () => emit("clearData"),
  });
}

defineExpose({ focusAddressBar });
</script>

<template>
  <div
    class="relative flex h-10 shrink-0 items-center gap-1 border-b border-stroke-divider bg-surface-panel px-2 select-none"
  >
    <div class="flex shrink-0 items-center gap-0.5">
      <UiIconButton
        size="sm"
        :label="t('common.back')"
        shortcut="$mod+["
        tooltip
        tooltip-side="top"
        :disabled="!canGoBack"
        @click="emit('navigate', 'back')"
      >
        <ArrowLeft class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        :label="t('spaces.publishing.browser.forward')"
        shortcut="$mod+]"
        tooltip
        tooltip-side="top"
        :disabled="!canGoForward"
        @click="emit('navigate', 'forward')"
      >
        <ArrowRight class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        :label="loading ? t('spaces.publishing.browser.stopLoading') : t('spaces.publishing.browser.reload')"
        :shortcut="loading ? undefined : '$mod+R'"
        tooltip
        tooltip-side="top"
        @click="emit('navigate', loading ? 'stop' : 'reload')"
      >
        <X v-if="loading" class="size-3.5" :stroke-width="1.6" />
        <RotateCw v-else class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </div>

    <div
      role="search"
      class="mx-1 flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-full border border-transparent bg-surface-control/60 px-2.5 transition-colors duration-120 focus-within:border-stroke-focus focus-within:bg-surface-raised hover:bg-surface-control"
    >
      <Search v-if="showSearchIcon" class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.75" />
      <LockKeyhole v-else-if="isSecure" class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.75" />
      <Globe v-else class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.75" />

      <input
        ref="addressInput"
        v-model="draftUrl"
        type="text"
        enterkeyhint="go"
        autocomplete="off"
        spellcheck="false"
        data-testid="browser-address-input"
        :placeholder="t('spaces.publishing.browser.urlPlaceholder')"
        class="min-w-0 flex-1 truncate bg-transparent text-caption text-fg-primary outline-none placeholder:text-fg-tertiary"
        @focus="handleFocus"
        @blur="handleBlur"
        @keydown.enter="handleEnter"
        @keydown.escape.prevent="handleEscape"
      />

      <template v-if="addressFocused && draftUrl.trim()">
        <button
          type="button"
          class="grid size-4.5 shrink-0 place-items-center rounded-full text-fg-tertiary transition-colors hover:bg-surface-control hover:text-fg-primary"
          :aria-label="t('common.clearSearch')"
          @mousedown.prevent
          @click="draftUrl = ''"
        >
          <X class="size-3" :stroke-width="1.75" />
        </button>
        <button
          type="button"
          data-testid="browser-address-submit"
          class="grid size-5 shrink-0 place-items-center rounded-full bg-surface-inverse text-fg-inverse transition-opacity hover:opacity-90"
          :aria-label="t('spaces.publishing.browser.urlPlaceholder')"
          @mousedown.prevent
          @click="submitAddress"
        >
          <CornerDownLeft class="size-3" :stroke-width="1.75" />
        </button>
      </template>
      <UiTooltip
        v-else-if="hasCustomZoom && !addressFocused"
        :text="t('spaces.publishing.browser.zoomReset')"
        shortcut="$mod+0"
        side="top"
      >
        <button
          type="button"
          class="shrink-0 rounded-full bg-surface-raised px-1.5 py-px text-caption-sm font-medium text-fg-secondary tabular-nums ring-1 ring-stroke-divider transition-colors hover:text-fg-primary"
          @click="emit('zoomChange', 1)"
        >
          {{ zoomPercent }}%
        </button>
      </UiTooltip>
    </div>

    <div class="flex shrink-0 items-center gap-0.5">
      <UiIconButton
        size="sm"
        :label="t('spaces.publishing.browser.copyUrl')"
        tooltip
        tooltip-side="top"
        @click="emit('copyUrl')"
      >
        <Link2 class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        :label="t('spaces.publishing.browser.deviceToolbar')"
        tooltip
        tooltip-side="top"
        :class="deviceBarOpen && 'bg-surface-selected text-fg-accent hover:bg-surface-selected'"
        @click="emit('toggleDeviceBar')"
      >
        <MonitorSmartphone class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiIconButton size="sm" :label="t('common.more')" tooltip tooltip-side="top" @click="openMoreMenu">
        <Ellipsis class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </div>

    <SpaceBrowserProgressBar :loading="loading" />
  </div>
</template>
