<script setup lang="ts">
import { ArrowUpRight, Check, X } from "@lucide/vue";
import { storeToRefs } from "pinia";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import { computed, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import { useCloudCampaignsStore } from "../foundation/cloud-account/cloud-campaigns-store";
import {
  campaignBadgeVariant,
  openSafeExternalUrl,
  resolveHttpUrl,
} from "../foundation/cloud-account/cloud-presentation";
import { DIALOG_LAYER_CLASSES, POPUP_ANIMATE_CLASSES } from "../shared/ui/ui-classes";
import UiBadge from "../shared/ui/UiBadge.vue";
import UiButton from "../shared/ui/UiButton.vue";

const DEFAULT_STACKED_RATIO = 16 / 9;

const props = defineProps<{ active: boolean }>();
const { t } = useI18n();
const campaigns = useCloudCampaignsStore();
const { activeCampaignDialog } = storeToRefs(campaigns);

const imageFailed = shallowRef(false);
const imageLoaded = shallowRef(false);
const naturalRatio = shallowRef<number | null>(null);

const visibleCampaign = computed(() => (props.active ? activeCampaignDialog.value : null));
const open = computed({
  get: () => visibleCampaign.value !== null,
  set: (nextOpen: boolean) => {
    if (!nextOpen && visibleCampaign.value) {
      campaigns.dismiss(visibleCampaign.value);
    }
  },
});

watch(
  visibleCampaign,
  (campaign) => {
    imageFailed.value = false;
    imageLoaded.value = false;
    naturalRatio.value = null;
    if (campaign) {
      campaigns.markPresented(campaign);
    }
  },
  { immediate: true },
);

const imageUrl = computed(() => (imageFailed.value ? null : resolveHttpUrl(visibleCampaign.value?.imageUrl)));
const safeCtaUrl = computed(() => resolveHttpUrl(visibleCampaign.value?.ctaUrl));
const hasCta = computed(() => Boolean(visibleCampaign.value?.ctaLabel && safeCtaUrl.value));

const layout = computed(() => {
  const mode = visibleCampaign.value?.modalLayout;
  if (mode === "split" && imageUrl.value) return "split";
  if (mode === "compact" || !imageUrl.value) return "compact";
  return "stacked";
});

const widthClass = computed(() => {
  if (layout.value === "split") return "max-w-[660px]";
  if (layout.value === "compact") return "max-w-[360px]";
  return "max-w-[380px]";
});

const stackedMediaStyle = computed(() => {
  const raw = naturalRatio.value ?? DEFAULT_STACKED_RATIO;
  const clamped = Math.min(2.1, Math.max(1.6, raw));
  return { aspectRatio: String(clamped) };
});

const closeButtonToneClass = computed(() => {
  if (layout.value === "stacked" && imageUrl.value) {
    return "bg-surface-stage/55 text-fg-on-image backdrop-blur-md hover:bg-surface-stage/75";
  }
  if (layout.value === "split" && imageUrl.value) {
    return "text-fg-tertiary hover:bg-surface-control hover:text-fg-primary sm:bg-surface-stage/55 sm:text-fg-on-image sm:backdrop-blur-md sm:hover:bg-surface-stage/75 sm:hover:text-fg-on-image";
  }
  return "text-fg-tertiary hover:bg-surface-control hover:text-fg-primary";
});

const badgeVariant = computed(() => campaignBadgeVariant(visibleCampaign.value?.tone));

function handleImageLoad(event: Event) {
  const target = event.target as HTMLImageElement | null;
  if (target && target.naturalWidth > 0 && target.naturalHeight > 0) {
    naturalRatio.value = target.naturalWidth / target.naturalHeight;
  }
  imageLoaded.value = true;
}

function handlePrimaryAction() {
  const campaign = visibleCampaign.value;
  if (!campaign) return;
  if (safeCtaUrl.value) {
    void openSafeExternalUrl(safeCtaUrl.value);
  }
  campaigns.dismiss(campaign);
}

function handleOpenAutoFocus(event: Event) {
  event.preventDefault();
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay
        :class="[
          'fixed inset-0 bg-surface-scrim duration-150 ease-standard data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
          DIALOG_LAYER_CLASSES.dialog.overlay,
        ]"
      />
      <DialogContent
        v-if="visibleCampaign"
        tabindex="-1"
        data-testid="cloud-campaign-dialog"
        :class="[
          POPUP_ANIMATE_CLASSES,
          'fixed top-1/2 left-1/2 flex max-h-[calc(100vh-4rem)] w-[calc(100vw-2.5rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-stroke-default bg-surface-panel shadow-dialog duration-150 ease-standard outline-none',
          DIALOG_LAYER_CLASSES.dialog.content,
          widthClass,
        ]"
        @open-auto-focus="handleOpenAutoFocus"
      >
        <DialogClose as-child>
          <button
            type="button"
            :aria-label="t('common.close')"
            :class="[
              'absolute top-3 right-3 z-10 grid size-7 place-items-center rounded-full transition-colors duration-100 ease-standard outline-none focus-visible:ring-2 focus-visible:ring-stroke-focus',
              closeButtonToneClass,
            ]"
          >
            <X class="size-3.5" :stroke-width="1.9" />
          </button>
        </DialogClose>

        <div
          :class="[
            'min-h-0 flex-1',
            layout === 'split'
              ? 'grid sm:min-h-[380px] sm:grid-cols-[minmax(0,300px)_minmax(0,1fr)]'
              : 'flex flex-col',
          ]"
        >
          <div
            v-if="layout === 'stacked' && imageUrl"
            :style="stackedMediaStyle"
            class="relative w-full shrink-0 overflow-hidden border-b border-stroke-divider bg-surface-muted"
          >
            <img
              :src="imageUrl"
              :alt="visibleCampaign.title"
              referrerpolicy="no-referrer"
              :class="[
                'h-full w-full object-cover object-center transition-opacity duration-200',
                imageLoaded ? 'opacity-100' : 'opacity-0',
              ]"
              @load="handleImageLoad"
              @error="imageFailed = true"
            />
          </div>

          <div
            :class="[
              'flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto',
              layout === 'split' ? 'p-7' : 'px-5 pt-4 pb-5',
              layout === 'compact' && 'pt-5',
            ]"
          >
            <div :class="layout === 'split' && 'my-auto'">
              <UiBadge v-if="visibleCampaign.badge" size="sm" :variant="badgeVariant" class="mb-2">
                {{ visibleCampaign.badge }}
              </UiBadge>
              <DialogTitle
                :class="[
                  'font-semibold tracking-title text-fg-primary',
                  layout === 'split' ? 'text-[19px] leading-[1.28]' : 'text-title',
                  layout === 'compact' && 'pr-7',
                ]"
              >
                {{ visibleCampaign.title }}
              </DialogTitle>
              <DialogDescription
                v-if="visibleCampaign.description"
                :class="[
                  'text-body leading-relaxed text-fg-secondary',
                  layout === 'split' ? 'mt-2' : 'mt-1.5',
                ]"
              >
                {{ visibleCampaign.description }}
              </DialogDescription>

              <ul
                v-if="visibleCampaign.highlights.length"
                :class="layout === 'split' ? 'mt-4 space-y-2' : 'mt-3.5 space-y-2'"
              >
                <li
                  v-for="(item, index) in visibleCampaign.highlights"
                  :key="index"
                  class="flex items-start gap-2 text-body text-fg-primary"
                >
                  <span
                    aria-hidden="true"
                    class="mt-0.5 grid size-4 shrink-0 place-items-center rounded-full bg-surface-control text-fg-primary"
                  >
                    <Check class="size-2.5" :stroke-width="2.5" />
                  </span>
                  <span class="min-w-0 flex-1 leading-snug">{{ item }}</span>
                </li>
              </ul>

              <div v-if="hasCta" :class="['mt-5', layout === 'split' && 'flex items-center justify-start']">
                <UiButton
                  size="md"
                  variant="primary"
                  :class="layout === 'split' ? 'min-w-28' : 'w-full'"
                  @click="handlePrimaryAction"
                >
                  {{ visibleCampaign.ctaLabel }}
                  <ArrowUpRight class="size-3.5" />
                </UiButton>
              </div>
            </div>
          </div>

          <div
            v-if="layout === 'split' && imageUrl"
            class="relative hidden overflow-hidden border-l border-stroke-divider bg-surface-muted sm:block"
          >
            <img
              :src="imageUrl"
              :alt="visibleCampaign.title"
              referrerpolicy="no-referrer"
              :class="[
                'absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-200',
                imageLoaded ? 'opacity-100' : 'opacity-0',
              ]"
              @load="handleImageLoad"
              @error="imageFailed = true"
            />
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
