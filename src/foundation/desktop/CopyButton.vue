<script setup lang="ts">
import { Check, Copy } from "@lucide/vue";
import { type HTMLAttributes } from "vue";
import { useI18n } from "vue-i18n";

import UiIconButton from "../../shared/ui/UiIconButton.vue";
import { useClipboardCopy } from "./use-clipboard-copy";

const props = withDefaults(
  defineProps<{
    text: string;
    label?: string | undefined;
    copiedLabel?: string | undefined;
    errorMessage?: string | undefined;
    size?: "sm" | "md" | undefined;
    iconClass?: HTMLAttributes["class"];
    class?: HTMLAttributes["class"];
  }>(),
  {
    size: "sm",
    iconClass: "size-3.5",
  },
);

const { t } = useI18n();
const { copied, copy } = useClipboardCopy();
</script>

<template>
  <UiIconButton
    :label="copied ? (copiedLabel ?? t('common.copied')) : (label ?? t('common.copy'))"
    tooltip
    :size="size"
    :class="props.class"
    @click="copy(text, errorMessage)"
  >
    <Check v-if="copied" :class="[iconClass, 'text-fg-accent']" />
    <Copy v-else :class="iconClass" />
  </UiIconButton>
</template>
