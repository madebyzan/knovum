<script setup lang="ts">
import { CornerDownLeft, Globe, MessageCircle, Search, X } from "@lucide/vue";
import { computed, nextTick, onMounted, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import { browserTabLabelFromUrl, looksLikeBrowserUrl } from "../browser-url";
import { SOCIAL_PLATFORM_CATALOG } from "../../publishing/destinations/catalog";
import { isSelfNamedPlatformMark, PUBLISH_PLATFORM_LABEL_KEYS } from "../../publishing/publish-labels";
import SpacePublishPlatformMark from "../../publishing/presentation/SpacePublishPlatformMark.vue";

const FEATURED_PLATFORM_IDS: readonly SocialPlatformId[] = [
  "x",
  "linkedin",
  "reddit",
  "youtube",
  "instagram",
];

const props = withDefaults(defineProps<{ autofocus?: boolean }>(), { autofocus: true });
const emit = defineEmits<{
  navigate: [rawUrl: string];
  openPlatform: [platformId: SocialPlatformId];
  openChat: [];
}>();

const { t } = useI18n();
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
  const byId = new Map(SOCIAL_PLATFORM_CATALOG.map((spec) => [spec.id, spec]));
  return FEATURED_PLATFORM_IDS.map((id) => byId.get(id)).filter(
    (spec): spec is (typeof SOCIAL_PLATFORM_CATALOG)[number] => Boolean(spec),
  );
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
  if (event.key === "Escape") {
    event.preventDefault();
    query.value = "";
    inputRef.value?.blur();
    return;
  }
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
  }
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
</script>

<template>
  <div class="@container flex min-h-full w-full flex-col justify-center bg-surface-canvas select-none">
    <div class="mx-auto w-full max-w-128 px-5 py-10">
      <div class="relative">
        <div
          role="search"
          class="flex h-10 items-center gap-2.5 rounded-full border border-stroke-default bg-surface-raised pr-2 pl-3.5 shadow-control transition-[border-color,box-shadow] duration-150 ease-standard hover:border-stroke-strong focus-within:border-stroke-focus focus-within:ring-2 focus-within:ring-stroke-focus/35"
        >
          <Search class="size-4 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            enterkeyhint="go"
            autocomplete="off"
            spellcheck="false"
            :placeholder="t('spaces.browser.urlPlaceholder')"
            class="min-w-0 flex-1 bg-transparent text-body text-fg-primary outline-none selection:bg-surface-selected placeholder:text-fg-tertiary"
            @focus="focused = true"
            @blur="focused = false"
            @keydown="handleKeyDown"
          />
          <Transition
            enter-active-class="transition-[opacity,transform] duration-120 ease-standard"
            leave-active-class="transition-[opacity,transform] duration-100 ease-standard"
            enter-from-class="opacity-0 scale-90"
            leave-to-class="opacity-0 scale-90"
          >
            <div v-if="query.trim()" class="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                class="grid size-6 shrink-0 place-items-center rounded-full text-fg-tertiary transition-[color,background-color,transform] duration-100 hover:bg-surface-control-hover hover:text-fg-primary active:scale-90"
                :aria-label="t('common.clearSearch')"
                @mousedown.prevent
                @click="query = ''"
              >
                <X class="size-3.5" :stroke-width="1.75" />
              </button>
              <button
                type="button"
                class="grid size-6 shrink-0 place-items-center rounded-full text-fg-accent transition-[color,background-color,transform] duration-100 hover:bg-surface-selected active:scale-90"
                :aria-label="t('spaces.browser.urlPlaceholder')"
                @mousedown.prevent
                @click="submitQuery"
              >
                <CornerDownLeft class="size-3.5" :stroke-width="1.85" />
              </button>
            </div>
          </Transition>
        </div>

        <Transition
          enter-active-class="transition-[opacity,transform] duration-140 ease-standard"
          leave-active-class="transition-[opacity,transform] duration-100 ease-standard"
          enter-from-class="opacity-0 -translate-y-1"
          leave-to-class="opacity-0 -translate-y-1"
        >
          <div
            v-if="showSuggestions"
            role="listbox"
            class="absolute inset-x-0 top-full z-20 mt-1.5 overflow-hidden rounded-xl border border-stroke-default bg-surface-overlay p-1 shadow-popover"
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
              <SpacePublishPlatformMark v-if="item.kind === 'platform'" :platform-id="item.platformId" class="size-4 shrink-0" />
              <Globe v-else-if="item.kind === 'navigate'" class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
              <Search v-else class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
              <span
                class="min-w-0 flex-1 truncate font-medium"
                :class="item.kind === 'platform' && isSelfNamedPlatformMark(item.platformId) && 'sr-only'"
              >
                {{ item.label }}
              </span>
              <span v-if="item.kind === 'platform'" class="shrink-0 text-caption-sm text-fg-tertiary">
                {{ item.host }}
              </span>
              <CornerDownLeft v-else-if="index === highlightedIndex" class="size-3 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
            </button>
          </div>
        </Transition>
      </div>

      <section class="mt-8">
        <div class="flex items-center justify-between gap-2 px-1">
          <h2 class="text-caption-sm font-medium text-fg-tertiary">
            {{ t("spaces.browser.quickOpen") }}
          </h2>
          <button
            type="button"
            class="rounded-md px-1.5 py-0.5 text-caption-sm text-fg-tertiary transition-colors duration-120 hover:bg-surface-control hover:text-fg-primary"
            :aria-expanded="expanded"
            @click="expanded = !expanded"
          >
            {{ expanded ? t("common.collapse") : t("spaces.browser.allPlatforms") }}
          </button>
        </div>

        <div class="mt-2.5 grid grid-cols-2 gap-2 @min-[440px]:grid-cols-3">
          <button
            type="button"
            class="flex flex-col items-start gap-2.5 rounded-xl bg-surface-control/55 px-3 py-2.5 text-left transition-[background-color,transform] duration-140 hover:bg-surface-control active:scale-[0.98] focus-visible:ring-1 focus-visible:ring-stroke-focus focus-visible:outline-none"
            @click="emit('openChat')"
          >
            <span class="grid size-7 place-items-center rounded-lg bg-surface-raised ring-1 ring-stroke-divider">
              <MessageCircle class="size-3.5 text-fg-secondary" :stroke-width="1.6" />
            </span>
            <span class="w-full truncate text-caption font-medium text-fg-primary">
              {{ t("spaces.conversation.conversations.create") }}
            </span>
          </button>

          <button
            v-for="spec in visiblePlatforms"
            :key="spec.id"
            type="button"
            class="flex flex-col items-start gap-2.5 rounded-xl bg-surface-control/55 px-3 py-2.5 text-left transition-[background-color,transform] duration-140 hover:bg-surface-control active:scale-[0.98] focus-visible:ring-1 focus-visible:ring-stroke-focus focus-visible:outline-none"
            @click="emit('openPlatform', spec.id)"
          >
            <span class="grid size-7 place-items-center rounded-lg bg-surface-raised ring-1 ring-stroke-divider">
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
