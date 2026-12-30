<script setup lang="ts">
import { Settings, X } from "@lucide/vue";
import { whenever } from "@vueuse/core";
import { groupBy } from "es-toolkit";
import { search } from "fast-fuzzy";
import { DialogClose, DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from "reka-ui";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import { useShortcutsStore } from "../../foundation/shortcuts/shortcut-store";
import type { AppCommand } from "../../shared/contracts/app-command";
import { fuzzySearchThreshold } from "../../shared/contracts/fuzzy-search-threshold";
import UiIconButton from "../../shared/ui/UiIconButton.vue";
import UiKbd from "../../shared/ui/UiKbd.vue";
import UiSearchInput from "../../shared/ui/UiSearchInput.vue";
import {
  CATEGORY_ORDER,
  collectShortcuts,
  LOCALE_KEY_BY_CATEGORY,
  type ShortcutListing,
} from "./shortcut-listings";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ commands: readonly AppCommand[] }>();
const emit = defineEmits<{ openSettings: [pane?: string] }>();
const { t } = useI18n();
const shortcutsStore = useShortcutsStore();

const query = shallowRef("");
whenever(
  () => !open.value,
  () => {
    query.value = "";
  },
);

function handleOpenCustomize() {
  open.value = false;
  emit("openSettings", "shortcuts");
}

const allShortcuts = computed<ShortcutListing[]>(() => {
  return collectShortcuts(props.commands, t, shortcutsStore.getEffectiveShortcut);
});

const filteredShortcuts = computed(() => {
  const needle = query.value.trim();
  if (!needle) return allShortcuts.value;
  return search(needle, [...allShortcuts.value], {
    keySelector: (shortcut) => `${shortcut.title} ${shortcut.shortcut}`,
    threshold: fuzzySearchThreshold(needle, 0.6),
  });
});

const groupedSections = computed(() => {
  const shortcutsByCategory = groupBy(filteredShortcuts.value, (shortcut) => shortcut.category);
  return CATEGORY_ORDER.filter((cat) => shortcutsByCategory[cat]?.length).map((cat) => ({
    category: cat,
    title: t(LOCALE_KEY_BY_CATEGORY[cat]),
    shortcuts: shortcutsByCategory[cat]!,
  }));
});
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-surface-scrim" />
      <DialogContent
        data-app-command-scope=""
        class="fixed top-4 right-4 bottom-4 z-50 flex w-90 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-stroke-default material-overlay outline-none select-none"
      >
        <div class="shrink-0 px-5 pt-4 pb-2">
          <div class="flex items-center justify-between">
            <DialogTitle class="text-title-sm font-semibold tracking-tight text-fg-primary">
              {{ t("shell.shortcuts.title") }}
            </DialogTitle>
            <div class="flex items-center gap-1">
              <UiIconButton
                :label="t('settings.shortcuts.title')"
                size="sm"
                tooltip
                @click="handleOpenCustomize"
              >
                <Settings class="size-3.5" :stroke-width="1.6" />
              </UiIconButton>
              <DialogClose as-child>
                <UiIconButton :label="t('common.close')" size="sm">
                  <X class="size-3.5" :stroke-width="1.6" />
                </UiIconButton>
              </DialogClose>
            </div>
          </div>

          <UiSearchInput
            v-model="query"
            autofocus
            class="mt-3"
            :label="t('shell.shortcuts.search')"
            :placeholder="t('shell.shortcuts.search')"
            @escape="open = false"
          />
        </div>

        <div
          class="scrollbar-none flex-1 space-y-4 overflow-y-auto px-5 pt-1 pb-5 [&::-webkit-scrollbar]:hidden"
        >
          <section v-for="section in groupedSections" :key="section.category">
            <h3 class="mt-3.5 mb-1.5 text-label font-semibold tracking-tight text-fg-primary first:mt-1">
              {{ section.title }}
            </h3>
            <div class="space-y-0.5">
              <div
                v-for="shortcut in section.shortcuts"
                :key="shortcut.id"
                class="flex h-7.5 items-center justify-between py-0.5 text-label"
              >
                <span class="truncate pr-2 font-normal text-fg-primary">{{ shortcut.title }}</span>
                <UiKbd :shortcut="shortcut.shortcut" variant="badge" class="shrink-0" />
              </div>
            </div>
          </section>

          <div
            v-if="!groupedSections.length"
            role="status"
            aria-live="polite"
            class="py-12 text-center text-label text-fg-tertiary"
          >
            {{ t("shell.shortcuts.noMatches") }}
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
