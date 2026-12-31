<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  CornerDownLeft,
  Ellipsis,
  Globe,
  LockKeyhole,
  MonitorSmartphone,
  RotateCw,
  Search,
  X,
} from "@lucide/vue";
import { computed, ref, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { SpaceBrowserUserAgent } from "../../../../shared/contracts/generated/spaces/SpaceBrowserUserAgent";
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
  userAgent: SpaceBrowserUserAgent;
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
const trimmedDraft = computed(() => draftUrl.value.trim());
const isDraftDirty = computed(
  () => Boolean(trimmedDraft.value) && trimmedDraft.value !== props.url.trim(),
);
const showSearchIcon = computed(
  () => addressFocused.value && Boolean(trimmedDraft.value) && !looksLikeBrowserUrl(draftUrl.value),
);
const zoomPercent = computed(() => Math.round(props.zoom * 100));
const hasCustomZoom = computed(() => zoomPercent.value !== 100);
const ICON_BTN_MOTION = "active:scale-95 transition-[color,background-color,opacity,transform] duration-120";

function focusAddressBar() {
  addressInput.value?.focus();
}

function handlePillMouseDown(event: MouseEvent) {
  if (addressFocused.value) return;
  if (event.target instanceof Element && event.target.closest("button")) return;
  if (event.target === addressInput.value) return;
  event.preventDefault();
  focusAddressBar();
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

function clearDraft() {
  draftUrl.value = "";
  addressInput.value?.focus();
}

function submitAddress() {
  const raw = trimmedDraft.value;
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
        :class="ICON_BTN_MOTION"
        :label="t('common.back')"
        tooltip
        tooltip-side="top"
        :disabled="!canGoBack"
        @click="emit('navigate', 'back')"
      >
        <ArrowLeft class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        :class="ICON_BTN_MOTION"
        :label="t('spaces.browser.forward')"
        tooltip
        tooltip-side="top"
        :disabled="!canGoForward"
        @click="emit('navigate', 'forward')"
      >
        <ArrowRight class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        :class="ICON_BTN_MOTION"
        :label="loading ? t('spaces.browser.stopLoading') : t('spaces.browser.reload')"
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
      class="group mx-1 flex h-7 min-w-0 flex-1 cursor-text items-center gap-1.5 rounded-full border border-stroke-divider bg-surface-control/70 px-2.5 transition-[background-color,border-color,box-shadow] duration-150 ease-standard hover:border-stroke-default hover:bg-surface-control focus-within:border-stroke-focus focus-within:bg-surface-raised focus-within:shadow-control focus-within:ring-2 focus-within:ring-stroke-focus/35"
      @mousedown="handlePillMouseDown"
    >
      <Search v-if="showSearchIcon" class="size-3 shrink-0 text-fg-accent transition-colors duration-150" :stroke-width="1.75" />
      <LockKeyhole v-else-if="isSecure" class="size-3 shrink-0 text-fg-tertiary transition-colors duration-150 group-focus-within:text-fg-secondary" :stroke-width="1.75" />
      <Globe v-else class="size-3 shrink-0 text-fg-tertiary transition-colors duration-150 group-focus-within:text-fg-secondary" :stroke-width="1.75" />

      <input
        ref="addressInput"
        v-model="draftUrl"
        type="text"
        enterkeyhint="go"
        autocomplete="off"
        spellcheck="false"
        data-testid="browser-address-input"
        :placeholder="t('spaces.browser.urlPlaceholder')"
        class="min-w-0 flex-1 truncate bg-transparent text-caption text-fg-primary outline-none selection:bg-surface-selected placeholder:text-fg-tertiary"
        @focus="handleFocus"
        @blur="handleBlur"
        @keydown.enter="handleEnter"
        @keydown.escape.prevent="handleEscape"
      />

      <Transition
        mode="out-in"
        enter-active-class="transition-[opacity,transform] duration-120 ease-standard"
        leave-active-class="transition-[opacity,transform] duration-100 ease-standard"
        enter-from-class="opacity-0 scale-90"
        leave-to-class="opacity-0 scale-90"
      >
        <div v-if="addressFocused && trimmedDraft" key="editing-actions" class="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            class="grid size-4.5 shrink-0 place-items-center rounded-full text-fg-tertiary transition-[color,background-color,transform] duration-100 hover:bg-surface-control-hover hover:text-fg-primary active:scale-90"
            :aria-label="t('common.clearSearch')"
            @mousedown.prevent
            @click="clearDraft"
          >
            <X class="size-3" :stroke-width="1.75" />
          </button>
          <button
            v-if="isDraftDirty"
            type="button"
            data-testid="browser-address-submit"
            class="grid size-5 shrink-0 place-items-center rounded-full text-fg-accent transition-[color,background-color,transform] duration-100 hover:bg-surface-selected active:scale-90"
            :aria-label="t('spaces.browser.urlPlaceholder')"
            @mousedown.prevent
            @click="submitAddress"
          >
            <CornerDownLeft class="size-3" :stroke-width="1.85" />
          </button>
        </div>
        <UiTooltip v-else-if="hasCustomZoom && !addressFocused" key="zoom-pill" :text="t('spaces.browser.zoomReset')" side="top">
          <button
            type="button"
            class="shrink-0 rounded-full bg-surface-raised px-1.5 py-px text-caption-sm font-medium text-fg-secondary tabular-nums ring-1 ring-stroke-divider transition-[color,background-color,transform] duration-100 hover:text-fg-primary active:scale-95"
            @click="emit('zoomChange', 1)"
          >
            {{ zoomPercent }}%
          </button>
        </UiTooltip>
      </Transition>
    </div>

    <div class="flex shrink-0 items-center gap-0.5">
      <UiIconButton
        size="sm"
        :label="t('spaces.browser.deviceToolbar')"
        tooltip
        tooltip-side="top"
        :active="deviceBarOpen"
        :class="[ICON_BTN_MOTION, deviceBarOpen && 'bg-surface-selected text-fg-accent hover:bg-surface-selected']"
        @click="emit('toggleDeviceBar')"
      >
        <MonitorSmartphone class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
      <UiIconButton
        size="sm"
        :class="ICON_BTN_MOTION"
        :label="t('common.more')"
        tooltip
        tooltip-side="top"
        @click="openMoreMenu"
      >
        <Ellipsis class="size-3.5" :stroke-width="1.6" />
      </UiIconButton>
    </div>

    <SpaceBrowserProgressBar :loading="loading" />
  </div>
</template>
