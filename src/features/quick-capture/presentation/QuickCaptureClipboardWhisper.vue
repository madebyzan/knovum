<script setup lang="ts">
import { Clipboard, FileText, Image as ImageIcon, Link2, X } from "@lucide/vue";
import { computed, shallowRef } from "vue";
import { useI18n } from "vue-i18n";

import type { SpaceClipboardContent } from "../../../shared/contracts/generated/spaces/SpaceClipboardContent";
import { fileNameFromPath } from "../quick-capture-classifier";

const props = defineProps<{
  snapshot: SpaceClipboardContent;
}>();

const emit = defineEmits<{
  insert: [];
  dismiss: [];
}>();

const { t } = useI18n();
const hovering = shallowRef(false);

const summary = computed(() => {
  if (props.snapshot.files.length > 0) {
    const first = fileNameFromPath(props.snapshot.files[0] ?? "");
    const extra = props.snapshot.files.length - 1;
    return {
      kind: "file" as const,
      label: extra > 0 ? `${first} +${extra}` : first,
      previewText: props.snapshot.files.map(fileNameFromPath).join("\n"),
    };
  }
  if (props.snapshot.imageDataUrl) {
    const dims =
      props.snapshot.imageWidth && props.snapshot.imageHeight
        ? `${props.snapshot.imageWidth}×${props.snapshot.imageHeight}`
        : "";
    return {
      kind: "image" as const,
      label: dims ? `${t("quickCapture.clipboard.image")} · ${dims}` : t("quickCapture.clipboard.image"),
      previewText: "",
    };
  }
  const text = (props.snapshot.text ?? "").trim();
  const isUrl = /^https?:\/\/\S+$/i.test(text);
  return {
    kind: isUrl ? ("url" as const) : ("text" as const),
    label: text.length > 56 ? `${text.slice(0, 56)}…` : text,
    previewText: text.slice(0, 240),
  };
});
</script>

<template>
  <div
    class="relative px-4 pb-2.5"
    @mouseenter="hovering = true"
    @mouseleave="hovering = false"
  >
    <div
      class="flex h-8 items-center justify-between gap-2 rounded-md bg-surface-muted px-2.5 text-caption transition-colors duration-150 ease-standard hover:bg-surface-control-hover"
    >
      <button
        type="button"
        data-testid="qc-clipboard-insert"
        class="flex min-w-0 flex-1 items-center gap-2 text-left text-fg-secondary transition-colors hover:text-fg-primary"
        @click="emit('insert')"
      >
        <ImageIcon v-if="summary.kind === 'image'" class="size-3.5 shrink-0 text-fg-tertiary" />
        <Link2 v-else-if="summary.kind === 'url'" class="size-3.5 shrink-0 text-fg-accent" />
        <FileText v-else-if="summary.kind === 'file'" class="size-3.5 shrink-0 text-fg-tertiary" />
        <Clipboard v-else class="size-3.5 shrink-0 text-fg-tertiary" />
        <span class="shrink-0 text-caption-sm text-fg-tertiary">
          {{ t("quickCapture.clipboard.prefix") }}
        </span>
        <span class="truncate text-fg-primary">{{ summary.label }}</span>
      </button>

      <button
        type="button"
        :aria-label="t('quickCapture.clipboard.dismiss')"
        class="rounded-md p-0.5 text-fg-tertiary transition-colors duration-150 ease-standard hover:bg-surface-control hover:text-fg-primary"
        @click.stop="emit('dismiss')"
      >
        <X class="size-3" />
      </button>
    </div>

    <div
      v-if="hovering"
      class="pointer-events-none absolute bottom-full left-4 right-4 z-20 mb-1.5 rounded-panel border border-stroke-default bg-surface-overlay p-2.5 shadow-popover"
    >
      <img
        v-if="snapshot.imageDataUrl"
        :src="snapshot.imageDataUrl"
        alt=""
        class="max-h-28 w-auto rounded-md object-contain"
      />
      <p
        v-else
        class="line-clamp-3 whitespace-pre-wrap break-words font-mono text-caption-sm leading-relaxed text-fg-secondary"
      >
        {{ summary.previewText }}
      </p>
    </div>
  </div>
</template>
