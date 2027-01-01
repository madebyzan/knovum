<script setup lang="ts">
import { ChevronDown, CornerDownLeft, Globe, MessageCircle, X } from "@lucide/vue";
import { nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import type { SpaceWebsiteEntry } from "../use-space-browser";

const props = withDefaults(
  defineProps<{
    websites?: readonly SpaceWebsiteEntry[];
  }>(),
  { websites: () => [] },
);
const emit = defineEmits<{
  navigate: [rawUrl: string, title?: string];
  openChat: [];
}>();

const { t } = useI18n();
const inputRef = useTemplateRef<HTMLInputElement>("inputRef");
const browserInputOpen = shallowRef(false);
const query = shallowRef("");
const websitesExpanded = shallowRef(true);
const brokenFaviconIds = shallowRef<ReadonlySet<string>>(new Set());

watch(
  () => props.websites,
  () => {
    if (brokenFaviconIds.value.size > 0) brokenFaviconIds.value = new Set();
  },
);

function openBrowserInput() {
  browserInputOpen.value = true;
  void nextTick(() => inputRef.value?.focus());
}

function closeBrowserInput() {
  query.value = "";
  browserInputOpen.value = false;
}

function submitQuery() {
  const raw = query.value.trim();
  if (!raw) return;
  emit("navigate", raw);
  closeBrowserInput();
}

function handleBlur() {
  if (!query.value.trim()) browserInputOpen.value = false;
}

function handleKeyDown(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeBrowserInput();
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    submitQuery();
  }
}

function markFaviconBroken(id: string) {
  if (brokenFaviconIds.value.has(id)) return;
  const next = new Set(brokenFaviconIds.value);
  next.add(id);
  brokenFaviconIds.value = next;
}
</script>

<template>
  <div class="flex min-h-full w-full flex-col justify-center bg-surface-canvas select-none">
    <div class="mx-auto w-full max-w-xl px-4 py-8">
      <div class="divide-y divide-stroke-divider">
        <div class="py-0.5">
          <div
            v-if="browserInputOpen"
            role="search"
            class="flex h-10 items-center gap-2.5 rounded-md bg-surface-raised px-2 ring-1 ring-stroke-focus"
          >
            <Globe class="size-4 shrink-0 text-fg-secondary" :stroke-width="1.6" />
            <input
              ref="inputRef"
              v-model="query"
              type="text"
              enterkeyhint="go"
              autocomplete="off"
              spellcheck="false"
              :placeholder="t('spaces.browser.urlPlaceholder')"
              class="min-w-0 flex-1 bg-transparent text-label text-fg-primary outline-none placeholder:text-fg-tertiary"
              @blur="handleBlur"
              @keydown="handleKeyDown"
            />
            <button
              v-if="query.trim()"
              type="button"
              class="grid size-6 shrink-0 place-items-center rounded-sm text-fg-tertiary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary active:bg-surface-control-pressed"
              :aria-label="t('spaces.browser.openBrowser')"
              @mousedown.prevent
              @click="submitQuery"
            >
              <CornerDownLeft class="size-3.5" :stroke-width="1.7" />
            </button>
            <button
              type="button"
              class="grid size-6 shrink-0 place-items-center rounded-sm text-fg-tertiary transition-colors duration-100 hover:bg-surface-control-hover hover:text-fg-primary active:bg-surface-control-pressed"
              :aria-label="t('common.close')"
              @mousedown.prevent
              @click="closeBrowserInput"
            >
              <X class="size-3.5" :stroke-width="1.7" />
            </button>
          </div>

          <button
            v-else
            type="button"
            class="flex h-10 w-full items-center gap-2.5 rounded-md px-2 text-left text-label font-medium text-fg-primary transition-colors duration-100 hover:bg-surface-control-hover active:bg-surface-control-pressed focus-visible:outline-1 focus-visible:outline-stroke-focus"
            @click="openBrowserInput"
          >
            <Globe class="size-4 shrink-0 text-fg-secondary" :stroke-width="1.6" />
            <span class="truncate">{{ t("spaces.browser.openBrowser") }}</span>
          </button>
        </div>

        <div class="py-0.5">
          <button
            type="button"
            class="flex h-10 w-full items-center gap-2.5 rounded-md px-2 text-left text-label font-medium text-fg-primary transition-colors duration-100 hover:bg-surface-control-hover active:bg-surface-control-pressed focus-visible:outline-1 focus-visible:outline-stroke-focus"
            @click="emit('openChat')"
          >
            <MessageCircle class="size-4 shrink-0 text-fg-secondary" :stroke-width="1.6" />
            <span class="truncate">{{ t("spaces.conversation.conversations.create") }}</span>
          </button>
        </div>
      </div>

      <section v-if="websites.length > 0" class="mt-6">
        <button
          type="button"
          class="flex items-center gap-1 rounded-sm px-2 py-1 text-caption-sm font-medium text-fg-tertiary transition-colors duration-100 hover:text-fg-secondary"
          :aria-expanded="websitesExpanded"
          @click="websitesExpanded = !websitesExpanded"
        >
          <span>{{ t("spaces.browser.spaceWebsites") }} ({{ websites.length }})</span>
          <ChevronDown
            class="size-3.5 transition-transform duration-150 ease-standard"
            :class="!websitesExpanded && '-rotate-90'"
            :stroke-width="1.75"
          />
        </button>

        <div v-if="websitesExpanded" class="mt-1 flex flex-col gap-0.5">
          <button
            v-for="site in websites"
            :key="site.id"
            type="button"
            class="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left transition-colors duration-100 hover:bg-surface-control-hover active:bg-surface-control-pressed focus-visible:outline-1 focus-visible:outline-stroke-focus"
            @click="emit('navigate', site.url, site.title)"
          >
            <img
              v-if="site.faviconUrl && !brokenFaviconIds.has(site.id)"
              :src="site.faviconUrl"
              alt=""
              class="size-4 shrink-0 rounded-xs object-contain"
              @error="markFaviconBroken(site.id)"
            />
            <Globe v-else class="size-4 shrink-0 text-fg-tertiary" :stroke-width="1.6" />
            <span class="min-w-0 flex-1 truncate text-caption font-medium text-fg-primary">
              {{ site.title }}
            </span>
            <span
              v-if="site.host && site.host !== site.title"
              class="max-w-28 shrink-0 truncate text-caption-sm text-fg-tertiary"
            >
              {{ site.host }}
            </span>
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
