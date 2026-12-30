<script setup lang="ts">
import { Check, ChevronDown } from "@lucide/vue";
import type { Editor } from "@tiptap/vue-3";
import { shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiDropdownMenu from "../../../../shared/ui/UiDropdownMenu.vue";
import UiDropdownMenuItem from "../../../../shared/ui/UiDropdownMenuItem.vue";
import UiSeparator from "../../../../shared/ui/UiSeparator.vue";
import UiTooltip from "../../../../shared/ui/UiTooltip.vue";

const props = defineProps<{ editor: Editor }>();
const { t } = useI18n();

const TEXT_COLORS = [
  { name: "gray", value: "var(--color-content-gray)" },
  { name: "yellow", value: "var(--color-content-yellow)" },
  { name: "green", value: "var(--color-content-green)" },
  { name: "blue", value: "var(--color-content-blue)" },
  { name: "purple", value: "var(--color-content-purple)" },
  { name: "pink", value: "var(--color-content-pink)" },
  { name: "red", value: "var(--color-content-red)" },
] as const;

const BG_COLORS = [
  { name: "gray", value: "color-mix(in oklab, var(--color-content-gray) 18%, transparent)" },
  { name: "yellow", value: "var(--color-content-yellow-subtle)" },
  { name: "green", value: "var(--color-content-green-subtle)" },
  { name: "blue", value: "var(--color-content-blue-subtle)" },
  { name: "purple", value: "color-mix(in oklab, var(--color-content-purple) 18%, transparent)" },
  { name: "pink", value: "var(--color-content-pink-subtle)" },
  { name: "red", value: "color-mix(in oklab, var(--color-content-red) 18%, transparent)" },
] as const;

const activeTextColor = shallowRef("");
const activeHighlight = shallowRef("");

function syncActiveColors() {
  if (props.editor.isDestroyed) return;
  activeTextColor.value = String(props.editor.getAttributes("textStyle").color ?? "");
  activeHighlight.value = String(props.editor.getAttributes("highlight").color ?? "");
}

watch(
  () => props.editor,
  (editor, _prev, cleanup) => {
    syncActiveColors();
    editor.on("selectionUpdate", syncActiveColors);
    editor.on("transaction", syncActiveColors);
    cleanup(() => {
      editor.off("selectionUpdate", syncActiveColors);
      editor.off("transaction", syncActiveColors);
    });
  },
  { immediate: true },
);
</script>

<template>
  <UiDropdownMenu align="start" :side-offset="6" class="max-h-80 w-48 overflow-y-auto">
    <template #trigger>
      <UiTooltip :text="t('spaces.richtext.colorMenu.title')" side="top">
        <button
          type="button"
          data-testid="bubble-color-trigger"
          :aria-label="t('spaces.richtext.colorMenu.title')"
          class="inline-flex h-(--knovum-control-height-sm) items-center gap-0.5 rounded-md px-1.5 text-label font-semibold text-fg-secondary transition-colors duration-100 outline-none hover:bg-surface-control-hover hover:text-fg-primary data-[state=open]:bg-surface-control"
        >
          <span
            class="grid size-4.5 place-items-center rounded text-[12px] leading-none font-semibold"
            :style="{
              color: activeTextColor || undefined,
              backgroundColor: activeHighlight || undefined,
            }"
          >
            A
          </span>
          <ChevronDown class="size-3 text-fg-tertiary" :stroke-width="1.6" />
        </button>
      </UiTooltip>
    </template>

    <div class="px-2 py-1 text-[11px] font-medium text-fg-tertiary">
      {{ t("spaces.richtext.colorMenu.text") }}
    </div>
    <UiDropdownMenuItem @select="editor.chain().focus().unsetColor().run()">
      <span
        class="grid size-4 place-items-center rounded border border-stroke-default text-[11px] font-semibold text-fg-primary"
        >A</span
      >
      <span class="min-w-0 flex-1 truncate">{{ t("spaces.richtext.colorMenu.default") }}</span>
      <Check v-if="!activeTextColor" class="ml-auto size-3 text-fg-accent" />
    </UiDropdownMenuItem>
    <UiDropdownMenuItem
      v-for="swatch in TEXT_COLORS"
      :key="`text-${swatch.name}`"
      @select="editor.chain().focus().setColor(swatch.value).run()"
    >
      <span
        class="grid size-4 place-items-center rounded border border-stroke-default text-[11px] font-semibold"
        :style="{ color: swatch.value }"
      >
        A
      </span>
      <span class="min-w-0 flex-1 truncate">{{ t(`spaces.richtext.table.tones.${swatch.name}`) }}</span>
      <Check v-if="activeTextColor === swatch.value" class="ml-auto size-3 text-fg-accent" />
    </UiDropdownMenuItem>

    <UiSeparator class="my-1" />
    <div class="px-2 py-1 text-[11px] font-medium text-fg-tertiary">
      {{ t("spaces.richtext.colorMenu.background") }}
    </div>
    <UiDropdownMenuItem @select="editor.chain().focus().unsetHighlight().run()">
      <span class="size-4 rounded border border-stroke-default bg-surface-canvas" />
      <span class="min-w-0 flex-1 truncate">{{ t("spaces.richtext.colorMenu.default") }}</span>
      <Check v-if="!activeHighlight" class="ml-auto size-3 text-fg-accent" />
    </UiDropdownMenuItem>
    <UiDropdownMenuItem
      v-for="swatch in BG_COLORS"
      :key="`bg-${swatch.name}`"
      @select="editor.chain().focus().setHighlight({ color: swatch.value }).run()"
    >
      <span class="size-4 rounded border border-stroke-default" :style="{ backgroundColor: swatch.value }" />
      <span class="min-w-0 flex-1 truncate">{{ t(`spaces.richtext.table.tones.${swatch.name}`) }}</span>
      <Check v-if="activeHighlight === swatch.value" class="ml-auto size-3 text-fg-accent" />
    </UiDropdownMenuItem>
  </UiDropdownMenu>
</template>
