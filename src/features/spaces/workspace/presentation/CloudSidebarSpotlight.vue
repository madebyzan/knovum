<script setup lang="ts">
import { ArrowUpRight, X } from "@lucide/vue";
import { storeToRefs } from "pinia";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { useCloudCampaignsStore } from "../../../../foundation/cloud-account/cloud-campaigns-store";
import {
  campaignBadgeVariant,
  openSafeExternalUrl,
  resolveHttpUrl,
} from "../../../../foundation/cloud-account/cloud-presentation";
import UiBadge from "../../../../shared/ui/UiBadge.vue";

const { t } = useI18n();
const campaigns = useCloudCampaignsStore();
const { sidebarSpotlights } = storeToRefs(campaigns);

const activeIndex = shallowRef(0);
const failedImageIds = shallowRef<ReadonlySet<string>>(new Set());

watch(
  () => sidebarSpotlights.value.length,
  (length) => {
    if (activeIndex.value >= length) {
      activeIndex.value = Math.max(0, length - 1);
    }
  },
);

const activeSpotlight = computed(() => sidebarSpotlights.value[activeIndex.value] ?? null);
const badgeVariant = computed(() => campaignBadgeVariant(activeSpotlight.value?.tone));
const spotlightImageUrl = computed(() => {
  const spotlight = activeSpotlight.value;
  if (!spotlight || failedImageIds.value.has(spotlight.id)) return null;
  return resolveHttpUrl(spotlight.imageUrl);
});
const safeCtaUrl = computed(() => resolveHttpUrl(activeSpotlight.value?.ctaUrl));
const hasFooter = computed(
  () => sidebarSpotlights.value.length > 1 || Boolean(activeSpotlight.value?.ctaLabel && safeCtaUrl.value),
);

function markImageFailed(campaignId: string) {
  const next = new Set(failedImageIds.value);
  next.add(campaignId);
  failedImageIds.value = next;
}

function handleOpenCta() {
  const spotlight = activeSpotlight.value;
  if (!spotlight || !safeCtaUrl.value) return;
  void openSafeExternalUrl(safeCtaUrl.value);
  if (spotlight.frequency === "once") {
    campaigns.dismiss(spotlight);
  }
}

function handleDismiss() {
  const spotlight = activeSpotlight.value;
  if (!spotlight) return;
  campaigns.dismiss(spotlight);
}
</script>

<template>
  <section
    v-if="activeSpotlight"
    data-testid="cloud-sidebar-spotlight"
    class="group mx-2.5 mb-2 shrink-0 overflow-hidden rounded-lg border border-stroke-default bg-surface-panel/95 transition-colors duration-150 hover:border-stroke-strong/70 hover:bg-surface-raised"
  >
    <div
      v-if="spotlightImageUrl"
      class="relative aspect-21/10 w-full overflow-hidden border-b border-stroke-divider bg-surface-muted"
    >
      <img
        :src="spotlightImageUrl"
        :alt="activeSpotlight.title"
        referrerpolicy="no-referrer"
        class="h-full w-full object-cover object-center"
        @error="markImageFailed(activeSpotlight.id)"
      />
      <button
        v-if="activeSpotlight.frequency !== 'persistent'"
        type="button"
        :aria-label="t('common.close')"
        class="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-surface-stage/60 text-fg-on-image opacity-0 backdrop-blur-md transition-opacity duration-150 outline-none group-hover:opacity-100 hover:bg-surface-stage/80 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-stroke-focus"
        @click="handleDismiss"
      >
        <X class="size-3" :stroke-width="2" />
      </button>
    </div>

    <div class="px-2.5 py-2">
      <div class="flex items-center gap-1.5">
        <h3 class="min-w-0 flex-1 truncate text-caption font-semibold text-fg-primary">
          {{ activeSpotlight.title }}
        </h3>
        <UiBadge v-if="activeSpotlight.badge" size="sm" :variant="badgeVariant" class="shrink-0">
          {{ activeSpotlight.badge }}
        </UiBadge>
        <button
          v-if="!spotlightImageUrl && activeSpotlight.frequency !== 'persistent'"
          type="button"
          :aria-label="t('common.close')"
          class="-mr-1 grid size-5 shrink-0 place-items-center rounded-md text-fg-tertiary opacity-0 transition-opacity duration-150 outline-none group-hover:opacity-100 hover:bg-surface-control hover:text-fg-primary focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-stroke-focus"
          @click="handleDismiss"
        >
          <X class="size-3" :stroke-width="1.75" />
        </button>
      </div>

      <p
        v-if="activeSpotlight.description"
        class="mt-1 line-clamp-2 text-caption-sm leading-relaxed text-fg-secondary"
      >
        {{ activeSpotlight.description }}
      </p>

      <div
        v-if="hasFooter"
        class="mt-2 flex items-center justify-between gap-2 border-t border-stroke-divider pt-1.5"
      >
        <div v-if="sidebarSpotlights.length > 1" class="flex items-center gap-1" role="tablist">
          <button
            v-for="(spotlight, index) in sidebarSpotlights"
            :key="spotlight.id"
            type="button"
            role="tab"
            :aria-selected="index === activeIndex"
            :aria-label="spotlight.title"
            class="h-1 rounded-full transition-all duration-150"
            :class="index === activeIndex ? 'w-3 bg-fg-primary' : 'w-1 bg-stroke-strong hover:bg-fg-tertiary'"
            @click="activeIndex = index"
          />
        </div>
        <span v-else />

        <button
          v-if="activeSpotlight.ctaLabel && safeCtaUrl"
          type="button"
          class="inline-flex items-center gap-0.5 text-caption-sm font-medium text-fg-primary transition-colors outline-none hover:text-fg-accent focus-visible:underline"
          @click="handleOpenCta"
        >
          <span>{{ activeSpotlight.ctaLabel }}</span>
          <ArrowUpRight class="size-3 shrink-0" :stroke-width="1.75" />
        </button>
      </div>
    </div>
  </section>
</template>
