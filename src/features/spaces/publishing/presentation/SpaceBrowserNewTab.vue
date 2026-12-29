<script setup lang="ts">
import { CornerDownLeft, Globe, Search, X } from "@lucide/vue";
import { computed, nextTick, onMounted, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
import { browserTabLabelFromUrl, looksLikeBrowserUrl } from "../browser-url";
import { SOCIAL_PLATFORM_CATALOG } from "../destinations/catalog";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const FEATURED_CN_IDS: readonly SocialPlatformId[] = [
  "wechat_official",
  "xiaohongshu",
  "zhihu",
  "bilibili",
  "x",
];
const FEATURED_GLOBAL_IDS: readonly SocialPlatformId[] = ["x", "youtube", "linkedin", "reddit", "instagram"];

const props = withDefaults(defineProps<{ autofocus?: boolean }>(), { autofocus: true });
const emit = defineEmits<{
  navigate: [rawUrl: string];
  openPlatform: [platformId: SocialPlatformId];
  openChat: [];
}>();

const { t, locale } = useI18n();
const inputRef = useTemplateRef<HTMLInputElement>("inputRef");
const query = shallowRef("");
const expanded = shallowRef(false);
const focused = shallowRef(false);
const highlightedIndex = shallowRef(0);

type SuggestionItem =
  | { readonly key: string; readonly kind: "navigate"; readonly value: string; readonly label: string }
  | { readonly key: string; readonly kind: "search"; readonly value: string; readonly label: string }
  | {
      readonly key: string;
      readonly kind: "platform";
      readonly platformId: SocialPlatformId;
      readonly label: string;
      readonly host: string;
    };

const visiblePlatforms = computed(() => {
  if (expanded.value) return SOCIAL_PLATFORM_CATALOG;
  const featured =
    locale.value === "zh-CN" || locale.value === "zh-TW" ? FEATURED_CN_IDS : FEATURED_GLOBAL_IDS;
  const byId = new Map(SOCIAL_PLATFORM_CATALOG.map((spec) => [spec.id, spec]));
  return featured
    .map((id) => byId.get(id))
    .filter((spec): spec is (typeof SOCIAL_PLATFORM_CATALOG)[number] => Boolean(spec));
});

const suggestions = computed<SuggestionItem[]>(() => {
  const trimmed = query.value.trim();
  if (!trimmed) return [];
  const lower = trimmed.toLowerCase();
  const primary: SuggestionItem = looksLikeBrowserUrl(trimmed)
    ? { key: "go", kind: "navigate", value: trimmed, label: trimmed }
    : { key: "search", kind: "search", value: trimmed, label: trimmed };
  const matches: SuggestionItem[] = SOCIAL_PLATFORM_CATALOG.filter((spec) => {
    const label = t(PUBLISH_PLATFORM_LABEL_KEYS[spec.id]).toLowerCase();
    const host = browserTabLabelFromUrl(spec.composeUrl).toLowerCase();
    return label.includes(lower) || host.includes(lower) || spec.id.includes(lower);
  })
    .slice(0, 4)
    .map((spec) => ({
      key: `plat-${spec.id}`,
      kind: "platform",
      platformId: spec.id,
      label: t(PUBLISH_PLATFORM_LABEL_KEYS[spec.id]),
      host: browserTabLabelFromUrl(spec.composeUrl),
    }));
  return [primary, ...matches];
});

const showSuggestions = computed(() => focused.value && suggestions.value.length > 0);
watch(suggestions, () => (highlightedIndex.value = 0));

function activateSuggestion(item: SuggestionItem) {
  if (item.kind === "platform") {
    emit("openPlatform", item.platformId);
  } else {
    emit("navigate", item.value);
  }
  query.value = "";
  focused.value = false;
}

function submitQuery() {
  const active = suggestions.value[highlightedIndex.value];
  if (active) {
    activateSuggestion(active);
    return;
  }
  const raw = query.value.trim();
  if (!raw) return;
  emit("navigate", raw);
  query.value = "";
}

function handleKeyDown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "Enter") {
    event.preventDefault();
    submitQuery();
    return;
  }
  if (!suggestions.value.length) return;
  if (event.key === "ArrowDown") {
    event.preventDefault();
    highlightedIndex.value = (highlightedIndex.value + 1) % suggestions.value.length;
  } else if (event.key === "ArrowUp") {
    event.preventDefault();
    highlightedIndex.value =
      (highlightedIndex.value - 1 + suggestions.value.length) % suggestions.value.length;
  } else if (event.key === "Escape") {
    event.preventDefault();
    query.value = "";
    inputRef.value?.blur();
  }
}

function focusOmnibar() {
  inputRef.value?.focus();
  inputRef.value?.select();
}

onMounted(() => {
  if (props.autofocus) void nextTick(() => inputRef.value?.focus());
});

watch(
  () => props.autofocus,
  (shouldFocus) => {
    if (shouldFocus) void nextTick(() => inputRef.value?.focus());
  },
);

defineExpose({ focusOmnibar });
</script>

<template>
  <div class="@container flex min-h-full w-full flex-col justify-center bg-surface-canvas select-none">
    <div class="mx-auto w-full max-w-128 px-5 py-10">
      <div class="relative">
        <div
          role="search"
          class="flex h-10 items-center gap-2.5 rounded-full border border-stroke-default bg-surface-raised pr-2 pl-3.5 shadow-xs transition-colors duration-150 focus-within:border-stroke-focus hover:border-stroke-strong"
        >
          <Search class="size-4 shrink-0 text-fg-tertiary" :stroke-width="1.65" />
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            enterkeyhint="go"
            autocomplete="off"
            spellcheck="false"
            :placeholder="t('spaces.publishing.browser.urlPlaceholder')"
            class="min-w-0 flex-1 bg-transparent text-body text-fg-primary outline-none placeholder:text-fg-tertiary"
            @focus="focused = true"
            @blur="focused = false"
            @keydown="handleKeyDown"
          />
          <template v-if="query.trim()">
            <button
              type="button"
              class="grid size-6 shrink-0 place-items-center rounded-full text-fg-tertiary transition-colors hover:bg-surface-control hover:text-fg-primary"
              :aria-label="t('common.clearSearch')"
              @mousedown.prevent
              @click="query = ''"
            >
              <X class="size-3.5" :stroke-width="1.75" />
            </button>
            <button
              type="button"
              class="grid size-6 shrink-0 place-items-center rounded-full bg-surface-inverse text-fg-inverse transition-opacity hover:opacity-90"
              :aria-label="t('spaces.publishing.browser.urlPlaceholder')"
              @mousedown.prevent
              @click="submitQuery"
            >
              <CornerDownLeft class="size-3.5" :stroke-width="1.75" />
            </button>
          </template>
        </div>

        <div
          v-if="showSuggestions"
          role="listbox"
          class="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-stroke-default bg-surface-overlay p-1 shadow-panel"
        >
          <button
            v-for="(item, index) in suggestions"
            :key="item.key"
            type="button"
            role="option"
            :aria-selected="index === highlightedIndex"
            class="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-caption transition-colors duration-100"
            :class="
              index === highlightedIndex
                ? 'bg-surface-control text-fg-primary'
                : 'text-fg-secondary hover:bg-surface-control/60 hover:text-fg-primary'
            "
            @mousedown.prevent="activateSuggestion(item)"
            @pointerenter="highlightedIndex = index"
          >
            <SpacePublishPlatformMark
              v-if="item.kind === 'platform'"
              :platform-id="item.platformId"
              class="size-4 shrink-0"
            />
            <Globe
              v-else-if="item.kind === 'navigate'"
              class="size-3.5 shrink-0 text-fg-tertiary"
              :stroke-width="1.65"
            />
            <Search v-else class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.65" />
            <span class="min-w-0 flex-1 truncate font-medium">{{ item.label }}</span>
            <span v-if="item.kind === 'platform'" class="shrink-0 text-caption-sm text-fg-tertiary">
              {{ item.host }}
            </span>
            <CornerDownLeft
              v-else-if="index === highlightedIndex"
              class="size-3 shrink-0 text-fg-tertiary"
              :stroke-width="1.6"
            />
          </button>
        </div>
      </div>

      <section class="mt-8">
        <div class="flex items-center justify-between gap-2 px-1">
          <h2 class="text-caption-sm font-medium text-fg-tertiary">
            {{ t("spaces.publishing.browser.quickOpen") }}
          </h2>
          <button
            type="button"
            class="rounded-md px-1.5 py-0.5 text-caption-sm text-fg-tertiary transition-colors duration-120 hover:bg-surface-control hover:text-fg-primary"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
          >
            {{ expanded ? t("common.collapse") : t("spaces.publishing.browser.allPlatforms") }}
          </button>
        </div>

        <div class="mt-2.5 grid grid-cols-2 gap-2 @min-[440px]:grid-cols-3">
          <button
            type="button"
            class="flex flex-col items-start gap-2.5 rounded-xl bg-surface-control/55 px-3 py-2.5 text-left transition-colors duration-140 hover:bg-surface-control focus-visible:ring-1 focus-visible:ring-stroke-focus focus-visible:outline-none"
            @click="emit('openChat')"
          >
            <span
              class="grid size-7 place-items-center rounded-lg bg-surface-raised ring-1 ring-stroke-divider"
            >
              <UiKnovumAiIcon class="size-3.5 text-fg-secondary" />
            </span>
            <span class="w-full truncate text-caption font-medium text-fg-primary">
              {{ t("spaces.conversation.conversations.create") }}
            </span>
          </button>

          <button
            v-for="spec in visiblePlatforms"
            :key="spec.id"
            type="button"
            class="flex flex-col items-start gap-2.5 rounded-xl bg-surface-control/55 px-3 py-2.5 text-left transition-colors duration-140 hover:bg-surface-control focus-visible:ring-1 focus-visible:ring-stroke-focus focus-visible:outline-none"
            @click="emit('openPlatform', spec.id)"
          >
            <span
              class="grid size-7 place-items-center rounded-lg bg-surface-raised ring-1 ring-stroke-divider"
            >
              <SpacePublishPlatformMark :platform-id="spec.id" class="size-3.5" />
            </span>
            <span class="w-full truncate text-caption font-medium text-fg-primary">
              {{ t(PUBLISH_PLATFORM_LABEL_KEYS[spec.id]) }}
            </span>
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
