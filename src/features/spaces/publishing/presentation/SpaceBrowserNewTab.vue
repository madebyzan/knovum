<script setup lang="ts">
import { MoreHorizontal, Search } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiKnovumAiIcon from "../../../../shared/ui/UiKnovumAiIcon.vue";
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

const emit = defineEmits<{
  navigate: [rawUrl: string];
  openPlatform: [platformId: SocialPlatformId];
  openChat: [];
}>();

const { t, locale } = useI18n();
const query = shallowRef("");
const expanded = shallowRef(false);

const visiblePlatforms = computed(() => {
  if (expanded.value) return SOCIAL_PLATFORM_CATALOG;
  const featured =
    locale.value === "zh-CN" || locale.value === "zh-TW" ? FEATURED_CN_IDS : FEATURED_GLOBAL_IDS;
  const byId = new Map(SOCIAL_PLATFORM_CATALOG.map((spec) => [spec.id, spec]));
  return featured
    .map((id) => byId.get(id))
    .filter((spec): spec is (typeof SOCIAL_PLATFORM_CATALOG)[number] => Boolean(spec));
});

function submitQuery() {
  const raw = query.value.trim();
  if (!raw) return;
  emit("navigate", raw);
  query.value = "";
}
</script>

<template>
  <div class="mx-auto flex min-h-full w-full max-w-lg flex-col justify-center px-6 py-12 select-none">
    <form
      class="flex h-10 items-center gap-2.5 rounded-full border border-stroke-default bg-surface-raised px-4 shadow-xs transition-colors duration-150 focus-within:border-stroke-focus"
      @submit.prevent="submitQuery"
    >
      <Search class="size-4 shrink-0 text-fg-tertiary" :stroke-width="1.65" />
      <input
        v-model="query"
        type="text"
        autocomplete="off"
        spellcheck="false"
        :placeholder="t('spaces.publishing.browser.urlPlaceholder')"
        class="min-w-0 flex-1 bg-transparent text-body text-fg-primary outline-none placeholder:text-fg-tertiary"
      />
    </form>

    <section class="mt-8">
      <div class="flex items-center justify-between gap-2 px-0.5">
        <h2 class="text-caption font-medium text-fg-tertiary">
          {{ t("spaces.publishing.browser.quickOpen") }}
        </h2>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-caption-sm text-fg-tertiary transition-colors duration-120 hover:bg-surface-control hover:text-fg-secondary"
          :aria-expanded="expanded"
          @click="expanded = !expanded"
        >
          <MoreHorizontal class="size-3.5" :stroke-width="1.65" />
          <span>{{ t("spaces.publishing.browser.allPlatforms") }}</span>
        </button>
      </div>

      <div class="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <button
          type="button"
          class="flex flex-col items-start gap-2.5 rounded-xl bg-surface-muted/65 px-3.5 py-3 text-left transition-colors duration-150 hover:bg-surface-control focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-stroke-focus"
          @click="emit('openChat')"
        >
          <UiKnovumAiIcon class="size-4 shrink-0 text-fg-secondary" />
          <span class="w-full truncate text-caption font-medium text-fg-primary">
            {{ t("spaces.conversation.conversations.create") }}
          </span>
        </button>

        <button
          v-for="spec in visiblePlatforms"
          :key="spec.id"
          type="button"
          class="flex flex-col items-start gap-2.5 rounded-xl bg-surface-muted/65 px-3.5 py-3 text-left transition-colors duration-150 hover:bg-surface-control focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-stroke-focus"
          @click="emit('openPlatform', spec.id)"
        >
          <SpacePublishPlatformMark :platform-id="spec.id" class="size-4 shrink-0" />
          <span class="w-full truncate text-caption font-medium text-fg-primary">
            {{ t(PUBLISH_PLATFORM_LABEL_KEYS[spec.id]) }}
          </span>
        </button>
      </div>
    </section>
  </div>
</template>
