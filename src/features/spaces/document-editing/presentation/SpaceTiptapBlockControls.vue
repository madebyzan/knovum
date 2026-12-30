<script setup lang="ts">
import { Check, ChevronDown, Heading, List, ListChecks, ListOrdered, Pilcrow, Quote } from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";
import { CalloutBlockIcon } from "../editor-icons";
import { LABEL_KEY_BY_HEADING_LEVEL, HEADING_LEVELS } from "../heading-levels";

const props = defineProps<{ editor: Editor }>();
const { t } = useI18n();
const activeHeading = computed(() =>
  HEADING_LEVELS.find((level) => props.editor.isActive("heading", { level })),
);
</script>

<template>
  <UiDropdownMenu align="start" :side-offset="5" class="min-w-48">
    <template #trigger>
      <UiTooltip :text="t('spaces.richtext.headings.typography')" side="top">
        <button
          type="button"
          class="flex h-(--knovum-control-height-sm) min-w-14 items-center justify-center gap-1 rounded-md px-1.5 text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary data-[state=open]:bg-surface-control"
          :aria-label="t('spaces.richtext.headings.typography')"
        >
          <Heading class="size-3.5" :stroke-width="1.6" />
          <span v-if="activeHeading" class="text-caption font-semibold">{{ activeHeading }}</span>
          <ChevronDown class="size-3" :stroke-width="1.6" />
        </button>
      </UiTooltip>
    </template>

    <UiDropdownMenuItem @select="editor.chain().focus().setParagraph().run()">
      <Pilcrow class="size-3.5" />
      <span class="min-w-0 flex-1 truncate">{{ t("spaces.richtext.paragraph") }}</span>
      <Check v-if="editor.isActive('paragraph')" class="ml-auto size-3 text-fg-accent" />
    </UiDropdownMenuItem>
    <UiDropdownMenuItem
      v-for="level in HEADING_LEVELS"
      :key="level"
      @select="editor.chain().focus().toggleHeading({ level }).run()"
    >
      <span class="w-5 font-semibold">H{{ level }}</span>
      <span class="min-w-0 flex-1 truncate">{{ t(LABEL_KEY_BY_HEADING_LEVEL[level]) }}</span>
      <Check v-if="editor.isActive('heading', { level })" class="ml-auto size-3 text-fg-accent" />
    </UiDropdownMenuItem>
  </UiDropdownMenu>

  <UiDropdownMenu align="start" :side-offset="5" class="min-w-48">
    <template #trigger>
      <UiTooltip :text="t('spaces.richtext.listStyles')" side="top">
        <button
          type="button"
          class="flex h-(--knovum-control-height-sm) min-w-12 items-center justify-center gap-0.5 rounded-md px-1.5 text-fg-secondary hover:bg-surface-control-hover hover:text-fg-primary data-[state=open]:bg-surface-control"
          :aria-label="t('spaces.richtext.listStyles')"
        >
          <List class="size-3.5" :stroke-width="1.6" />
          <ChevronDown class="size-3" />
        </button>
      </UiTooltip>
    </template>

    <UiDropdownMenuItem @select="editor.chain().focus().toggleBulletList().run()">
      <List class="size-3.5" />{{ t("spaces.richtext.bulletList") }}
    </UiDropdownMenuItem>
    <UiDropdownMenuItem @select="editor.chain().focus().toggleOrderedList().run()">
      <ListOrdered class="size-3.5" />{{ t("spaces.richtext.orderedList") }}
    </UiDropdownMenuItem>
    <UiDropdownMenuItem @select="editor.chain().focus().toggleTaskList().run()">
      <ListChecks class="size-3.5" />{{ t("spaces.richtext.taskList") }}
    </UiDropdownMenuItem>
  </UiDropdownMenu>

  <UiIconButton
    :label="t('spaces.richtext.blockquote')"
    tooltip
    size="sm"
    :active="editor.isActive('blockquote')"
    @click="editor.chain().focus().toggleBlockquote().run()"
  >
    <Quote class="size-3.5" :stroke-width="1.6" />
  </UiIconButton>
  <UiIconButton
    :label="t('spaces.richtext.callout.title')"
    tooltip
    size="sm"
    :active="editor.isActive('callout')"
    @click="editor.chain().focus().toggleCallout('note').run()"
  >
    <CalloutBlockIcon class="size-3.5" :stroke-width="1.6" />
  </UiIconButton>
</template>
