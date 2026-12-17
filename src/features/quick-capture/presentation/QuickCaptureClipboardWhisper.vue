<script setup lang="ts">
import { Clipboard, FileText, Link2, X } from "@lucide/vue";
import { basename } from "pathe";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

import type { SpaceClipboardContent } from "../../../shared/contracts/generated/spaces/SpaceClipboardContent";

const props = defineProps<{
  snapshot: SpaceClipboardContent;
}>();

const emit = defineEmits<{
  insert: [];
  dismiss: [];
}>();

const { t } = useI18n();

function summarizeFiles(files: readonly string[]) {
  const first = basename(files[0] ?? "");
  const extra = files.length - 1;
  return { kind: "file" as const, label: extra > 0 ? `${first} +${extra}` : first };
}

function summarizeImage(snapshot: SpaceClipboardContent, imageLabel: string) {
  const hasDims = Boolean(snapshot.imageWidth && snapshot.imageHeight);
  return {
    kind: "image" as const,
    label: hasDims ? `${imageLabel} · ${snapshot.imageWidth}×${snapshot.imageHeight}` : imageLabel,
  };
}

function summarizeText(rawText: string | null) {
  const text = (rawText ?? "").trim().replace(/\s+/g, " ");
  const isUrl = /^https?:\/\/\S+$/i.test(text);
  return {
    kind: isUrl ? ("url" as const) : ("text" as const),
    label: text.length > 64 ? `${text.slice(0, 64)}…` : text,
  };
}

const summary = computed(() => {
  if (props.snapshot.files.length > 0) return summarizeFiles(props.snapshot.files);
  if (props.snapshot.imageDataUrl) return summarizeImage(props.snapshot, t("quickCapture.clipboard.image"));
  return summarizeText(props.snapshot.text);
});
</script>

<template>
  <div class="px-4 pb-2.5">
    <div
      class="group flex h-8 items-center gap-1.5 rounded-md bg-surface-muted/75 pr-1.5 pl-2.5 text-caption ring-1 ring-stroke-default/70 transition-colors duration-150 ease-standard ring-inset hover:bg-surface-control-hover hover:ring-stroke-default-hover"
    >
      <button
        type="button"
        data-testid="qc-clipboard-insert"
        class="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none"
        @click="emit('insert')"
      >
        <img
          v-if="summary.kind === 'image' && snapshot.imageDataUrl"
          :src="snapshot.imageDataUrl"
          alt=""
          class="size-5 shrink-0 rounded object-cover ring-1 ring-stroke-default"
        />
        <Link2
          v-else-if="summary.kind === 'url'"
          :stroke-width="1.65"
          class="size-3.5 shrink-0 text-fg-accent"
        />
        <FileText
          v-else-if="summary.kind === 'file'"
          :stroke-width="1.65"
          class="size-3.5 shrink-0 text-fg-tertiary"
        />
        <Clipboard v-else :stroke-width="1.65" class="size-3.5 shrink-0 text-fg-tertiary" />

        <span class="shrink-0 text-caption-sm text-fg-tertiary">
          {{ t("quickCapture.clipboard.prefix") }}
        </span>
        <span class="truncate text-fg-primary">{{ summary.label }}</span>
      </button>

      <kbd
        class="pointer-events-none shrink-0 font-mono text-[10px] leading-none text-fg-tertiary/70 transition-opacity duration-150 group-hover:text-fg-secondary"
      >
        Tab
      </kbd>

      <button
        type="button"
        :aria-label="t('quickCapture.clipboard.dismiss')"
        class="inline-flex size-5 shrink-0 items-center justify-center rounded text-fg-tertiary/65 transition-colors duration-150 ease-standard hover:bg-surface-control-hover hover:text-fg-primary active:bg-surface-control-pressed"
        @click.stop="emit('dismiss')"
      >
        <X :stroke-width="1.75" class="size-3" />
      </button>
    </div>
  </div>
</template>
