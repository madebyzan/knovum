<script setup lang="ts">
import { Check, Plus, X } from "@lucide/vue";
import { ref } from "vue";
import { useI18n } from "vue-i18n";

import type { SocialPlatformId } from "../../../../shared/contracts/generated/spaces/SocialPlatformId";
import UiPopover from "../../../../shared/ui/UiPopover.vue";
import { listPlatformsByRegion } from "../destinations/catalog";
import type { PublishConstraintIssue } from "../destinations/validation";
import { PUBLISH_PLATFORM_LABEL_KEYS } from "../publish-labels";
import SpacePublishPlatformMark from "./SpacePublishPlatformMark.vue";

const props = defineProps<{
  selectedPlatforms: readonly SocialPlatformId[];
  activePlatform: SocialPlatformId;
  issuesByPlatform: Partial<Record<SocialPlatformId, PublishConstraintIssue[]>>;
}>();

const emit = defineEmits<{
  toggle: [platformId: SocialPlatformId];
  selectActive: [platformId: SocialPlatformId];
}>();

const { t } = useI18n();
const open = ref(false);
const chinaPlatforms = listPlatformsByRegion("china");
const internationalPlatforms = listPlatformsByRegion("international");

function hasError(id: SocialPlatformId): boolean {
  return Boolean(props.issuesByPlatform[id]?.some((issue) => issue.severity === "error"));
}

function hasWarning(id: SocialPlatformId): boolean {
  return Boolean(props.issuesByPlatform[id]?.some((issue) => issue.severity === "warning"));
}

function pickPlatform(id: SocialPlatformId) {
  emit("selectActive", id);
  open.value = false;
}
</script>

<template>
  <div class="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
    <div
      class="inline-flex min-w-0 items-center gap-0.5 rounded-lg bg-surface-control p-0.5"
      role="tablist"
    >
      <div
        v-for="id in selectedPlatforms"
        :key="id"
        class="group relative inline-flex h-7 shrink-0 items-center rounded-md transition-all duration-150 ease-standard"
        :class="
          activePlatform === id
            ? 'bg-surface-raised font-medium text-fg-primary shadow-control'
            : 'text-fg-secondary hover:text-fg-primary'
        "
      >
        <button
          type="button"
          role="tab"
          :aria-selected="activePlatform === id"
          class="inline-flex h-full items-center gap-1.5 px-2.5 text-caption"
          @click="emit('selectActive', id)"
        >
          <SpacePublishPlatformMark
            :platform-id="id"
            class="size-3.5 shrink-0 transition-opacity duration-150"
            :class="activePlatform === id ? 'opacity-100' : 'opacity-70 group-hover:opacity-95'"
          />
          <span>{{ t(PUBLISH_PLATFORM_LABEL_KEYS[id]) }}</span>
          <span
            v-if="hasError(id) || hasWarning(id)"
            class="size-1.5 shrink-0 rounded-full"
            :class="hasError(id) ? 'bg-fg-danger' : 'bg-fg-warning'"
          />
        </button>
        <button
          v-if="selectedPlatforms.length > 1"
          type="button"
          class="mr-1 -ml-1 rounded p-0.5 text-fg-tertiary opacity-0 transition-opacity duration-120 group-hover:opacity-100 hover:bg-surface-control hover:text-fg-primary"
          :aria-label="t('common.remove')"
          @click.stop="emit('toggle', id)"
        >
          <X class="size-3" :stroke-width="1.65" />
        </button>
      </div>
    </div>

    <UiPopover v-model:open="open" align="start" class="w-76 p-3">
      <template #trigger>
        <button
          type="button"
          class="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-fg-secondary transition-colors duration-120 hover:bg-surface-control-hover hover:text-fg-primary"
          :aria-label="t('spaces.publishing.destinations.addPlatform')"
          :title="t('spaces.publishing.destinations.addPlatform')"
        >
          <Plus class="size-3.5" :stroke-width="1.65" />
        </button>
      </template>

      <section class="space-y-3">
        <div class="flex items-center justify-between px-0.5">
          <h3 class="text-caption font-semibold text-fg-primary">
            {{ t("spaces.publishing.destinations.title") }}
          </h3>
          <span
            class="rounded-md bg-surface-muted px-2 py-0.5 text-caption-sm text-fg-tertiary tabular-nums"
          >
            {{ selectedPlatforms.length }}
          </span>
        </div>

        <div
          v-for="group in [
            { key: 'china', label: t('spaces.publishing.destinations.china'), platforms: chinaPlatforms },
            {
              key: 'international',
              label: t('spaces.publishing.destinations.international'),
              platforms: internationalPlatforms,
            },
          ]"
          :key="group.key"
          class="space-y-1"
        >
          <p class="px-1 text-caption-sm font-medium text-fg-tertiary">{{ group.label }}</p>
          <div class="grid grid-cols-2 gap-1">
            <div
              v-for="spec in group.platforms"
              :key="spec.id"
              class="flex items-center gap-1.5 rounded-md px-2 py-1.5 transition-colors duration-120"
              :class="
                activePlatform === spec.id
                  ? 'bg-surface-selected text-fg-primary'
                  : 'text-fg-secondary hover:bg-surface-control-hover'
              "
            >
              <button
                type="button"
                class="flex size-3.5 shrink-0 items-center justify-center rounded border transition-colors"
                :class="
                  selectedPlatforms.includes(spec.id)
                    ? 'border-stroke-accent bg-surface-accent text-fg-on-accent'
                    : 'border-stroke-strong bg-surface-raised'
                "
                :aria-label="t(PUBLISH_PLATFORM_LABEL_KEYS[spec.id])"
                @click.stop="emit('toggle', spec.id)"
              >
                <Check v-if="selectedPlatforms.includes(spec.id)" class="size-2.5" :stroke-width="2.6" />
              </button>

              <button
                type="button"
                class="flex min-w-0 flex-1 items-center justify-between gap-1.5 text-left text-caption font-medium"
                @click="pickPlatform(spec.id)"
              >
                <span class="inline-flex min-w-0 items-center gap-1.5">
                  <SpacePublishPlatformMark :platform-id="spec.id" class="size-3.5 shrink-0 opacity-80" />
                  <span class="truncate">{{ t(PUBLISH_PLATFORM_LABEL_KEYS[spec.id]) }}</span>
                </span>
                <span
                  v-if="selectedPlatforms.includes(spec.id) && (hasError(spec.id) || hasWarning(spec.id))"
                  class="size-1.5 shrink-0 rounded-full"
                  :class="hasError(spec.id) ? 'bg-fg-danger' : 'bg-fg-warning'"
                />
              </button>
            </div>
          </div>
        </div>
      </section>
    </UiPopover>
  </div>
</template>
