<script setup lang="ts">
import {
  ArrowUpRight,
  Check,
  FileText,
  Folder,
  Globe,
  Hash,
  Highlighter,
  Layers,
  Loader2,
  X,
} from "@lucide/vue";
import { useTextareaAutosize } from "@vueuse/core";
import {
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
  TagsInputRoot,
} from "reka-ui";
import { computed, ref, watch } from "vue";

import type { ExtractedPageSnapshot } from "../capture/page-extractor";
import { saveLastClipSpaceId } from "../capture/preferences";
import type { StoredGatewayConfig } from "../gateway/client";
import {
  type CapturePayloadInput,
  type CaptureResult,
  captureToGateway,
  type DuplicateNodeMatch,
  type GatewaySectionItem,
  type GatewaySpaceItem,
  getSpaceStructure,
  openInKnovumDesktop,
} from "../gateway/knowledge-api";
import PopupSelect, { type PopupSelectOption } from "./PopupSelect.vue";

type CaptureKind = "webpage" | "selection" | "note";

export interface CapturedPayloadEvent {
  readonly kind: CaptureKind;
  readonly spaceId: string;
  readonly nodeId?: string | undefined;
  readonly title: string;
  readonly url?: string | undefined;
}

const INBOX_SPACE = "__inbox__";
const NO_SECTION = "__none__";
const isMac = /mac/iu.test(navigator.platform || navigator.userAgent);

const props = defineProps<{
  config: StoredGatewayConfig;
  page: ExtractedPageSnapshot;
  spaces: readonly GatewaySpaceItem[];
  initialSpaceId: string;
  duplicates: readonly DuplicateNodeMatch[];
}>();

const emit = defineEmits<{
  error: [message?: string];
  captured: [payload: CapturedPayloadEvent];
}>();

const defaultKind = (snap: ExtractedPageSnapshot): CaptureKind =>
  !snap.clippable ? "note" : snap.selectionText ? "selection" : "webpage";

const kind = ref<CaptureKind>(defaultKind(props.page));
const title = ref(props.page.clippable ? props.page.title : "");
const tags = ref<string[]>([]);
const selectedSpaceId = ref(props.initialSpaceId || props.spaces[0]?.id || INBOX_SPACE);
const selectedSectionId = ref(NO_SECTION);
const sections = ref<GatewaySectionItem[]>([]);
const saveState = ref<"idle" | "saving" | "saved">("idle");
const savedTarget = ref<{ spaceId: string; nodeId?: string | undefined; label: string } | null>(null);

const { textarea, input: noteText } = useTextareaAutosize({ styleProp: "minHeight" });

const firstDuplicate = computed(() => props.duplicates[0] ?? null);
const spaceOptions = computed<PopupSelectOption[]>(() =>
  props.spaces.length === 0
    ? [{ value: INBOX_SPACE, label: "Inbox" }]
    : props.spaces.map((s) => ({ value: s.id, label: s.title })),
);
const sectionOptions = computed<PopupSelectOption[]>(() => [
  { value: NO_SECTION, label: "No section", muted: true },
  ...sections.value.map((s) => ({ value: s.sectionId, label: s.title })),
]);
const notePlaceholder = computed(() => {
  if (kind.value === "note") return "Markdown…";
  if (kind.value === "selection") return "Comment…";
  return "Note…";
});
const buttonLabel = computed(() => {
  if (saveState.value === "saving") return "Saving…";
  if (kind.value === "selection") return "Save highlight";
  if (kind.value === "note") return "Save note";
  return "Save page";
});

function resetSaved(): void {
  saveState.value = "idle";
  savedTarget.value = null;
}

watch([() => props.initialSpaceId, () => props.spaces], ([nextInitial, nextSpaces]) => {
  const valid = nextSpaces.some((s) => s.id === selectedSpaceId.value);
  if (nextInitial && nextSpaces.some((s) => s.id === nextInitial)) {
    selectedSpaceId.value = nextInitial;
  } else if (!valid) {
    selectedSpaceId.value = nextSpaces[0]?.id || INBOX_SPACE;
  }
});

watch(
  () => [props.page.url, props.page] as const,
  ([, snap]) => {
    kind.value = defaultKind(snap);
    title.value = snap.clippable ? snap.title : "";
    noteText.value = "";
    tags.value = [];
    resetSaved();
  },
);

watch(
  selectedSpaceId,
  async (spaceId, _prev, onCleanup) => {
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    selectedSectionId.value = NO_SECTION;
    if (!spaceId || spaceId === INBOX_SPACE) {
      sections.value = [];
      return;
    }
    const fetched = await getSpaceStructure(props.config, spaceId);
    if (!cancelled) sections.value = fetched;
  },
  { immediate: true },
);

function selectKind(next: CaptureKind): void {
  if ((next === "selection" && !props.page.selectionText) || (next === "webpage" && !props.page.clippable)) {
    return;
  }
  kind.value = next;
  resetSaved();
  if (next === "note" && title.value === props.page.title) {
    title.value = "";
  } else if (next !== "note" && props.page.clippable && !title.value.trim()) {
    title.value = props.page.title;
  }
}

interface CommonCaptureFields {
  readonly spaceId: string | undefined;
  readonly sectionId: string | undefined;
  readonly title: string | undefined;
  readonly tags: string[];
}

function buildPagePayload(common: CommonCaptureFields, cleanNote: string): CapturePayloadInput {
  const page = props.page;
  const resolvedTitle = common.title ?? page.title;
  if (kind.value === "selection") {
    return {
      kind: "selection",
      ...common,
      title: resolvedTitle,
      text: page.selectionText,
      sourceUrl: page.url,
      sourceTitle: page.title,
      note: cleanNote || undefined,
    };
  }
  return {
    kind: "webpage",
    ...common,
    title: resolvedTitle,
    url: page.url,
    canonicalUrl: page.canonicalUrl ?? undefined,
    pageTitle: page.title,
    description: cleanNote || page.description || undefined,
    contentPreview: page.contentPreview || undefined,
    sections: page.sections,
  };
}

function buildPayload(spaceId: string | undefined): CapturePayloadInput | null {
  const common: CommonCaptureFields = {
    spaceId,
    sectionId: selectedSectionId.value === NO_SECTION ? undefined : selectedSectionId.value,
    title: title.value.trim() || undefined,
    tags: tags.value,
  };
  const cleanNote = noteText.value.trim();
  if (kind.value !== "note") return buildPagePayload(common, cleanNote);
  if (!cleanNote) {
    emit("error", "Write a note before saving.");
    textarea.value?.focus();
    return null;
  }
  return { kind: "note", ...common, text: cleanNote };
}

async function openNode(spaceId: string, nodeId?: string): Promise<void> {
  if (await openInKnovumDesktop(props.config, { spaceId, nodeId })) {
    window.close();
  } else {
    emit("error", "Could not focus Knovum Desktop.");
  }
}

function resolveSavedLabel(spaceId: string, alreadyExists?: boolean): string {
  if (!alreadyExists) return "Saved";
  return `In ${props.spaces.find((s) => s.id === spaceId)?.title ?? "Knovum"}`;
}

async function submit(): Promise<void> {
  if (saveState.value === "saving") return;
  emit("error");
  const spaceId = selectedSpaceId.value === INBOX_SPACE ? undefined : selectedSpaceId.value;
  const payload = buildPayload(spaceId);
  if (!payload) return;

  saveState.value = "saving";
  if (spaceId) await saveLastClipSpaceId(spaceId);
  const result = await captureToGateway(props.config, payload);
  if (!result.ok) {
    saveState.value = "idle";
    emit("error", result.error);
    return;
  }

  completeSave(result, spaceId);
}

function completeSave(result: CaptureResult, spaceId: string | undefined): void {
  const resolvedSpaceId = result.spaceId ?? spaceId ?? "";
  savedTarget.value = {
    spaceId: resolvedSpaceId,
    nodeId: result.nodeId,
    label: resolveSavedLabel(resolvedSpaceId, result.alreadyExists),
  };
  saveState.value = "saved";
  emit("captured", {
    kind: kind.value,
    spaceId: resolvedSpaceId,
    nodeId: result.nodeId,
    title: result.title || title.value.trim() || props.page.title,
    url: kind.value === "webpage" ? (props.page.canonicalUrl ?? props.page.url) : undefined,
  });
  noteText.value = "";
  tags.value = [];
  if (kind.value === "note") title.value = "";
}

function onFormKeydown(event: KeyboardEvent): void {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    if (saveState.value === "idle") void submit();
  }
}
</script>

<template>
  <form class="flex flex-col gap-3 p-3.5" @submit.prevent="submit" @keydown="onFormKeydown">
    <div v-if="kind !== 'note' && page.clippable" class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-1.5">
        <img
          v-if="page.favIconUrl"
          :src="page.favIconUrl"
          alt=""
          class="h-3.5 w-3.5 shrink-0 rounded-[3px] object-cover"
        />
        <span class="truncate text-[12px] text-zinc-500 dark:text-zinc-400">{{ page.host }}</span>
      </div>
      <button
        v-if="firstDuplicate"
        type="button"
        class="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-medium text-emerald-700 transition hover:bg-emerald-500/18 dark:text-emerald-400"
        @click="openNode(firstDuplicate.spaceId, firstDuplicate.nodeId)"
      >
        Saved in {{ firstDuplicate.spaceTitle }}
        <ArrowUpRight class="h-3 w-3" />
      </button>
    </div>

    <div
      class="grid grid-cols-3 gap-0.5 rounded-lg bg-zinc-100/90 p-0.5 dark:bg-white/[0.06]"
      role="group"
      aria-label="Capture mode"
    >
      <button
        type="button"
        :disabled="!page.clippable"
        :class="[
          'inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-[12px] font-medium transition',
          kind === 'webpage'
            ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
            : 'text-zinc-500 hover:text-zinc-800 disabled:opacity-35 dark:text-zinc-400 dark:hover:text-zinc-200',
        ]"
        @click="selectKind('webpage')"
      >
        <Globe class="h-3.5 w-3.5" />
        Page
      </button>
      <button
        type="button"
        :disabled="!page.selectionText"
        :title="page.selectionText ? 'Save selected text' : 'Select text on the page first'"
        :class="[
          'inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-[12px] font-medium transition',
          kind === 'selection'
            ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
            : 'text-zinc-500 hover:text-zinc-800 disabled:opacity-35 dark:text-zinc-400 dark:hover:text-zinc-200',
        ]"
        @click="selectKind('selection')"
      >
        <Highlighter class="h-3.5 w-3.5" />
        Highlight
      </button>
      <button
        type="button"
        :class="[
          'inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-[12px] font-medium transition',
          kind === 'note'
            ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
            : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200',
        ]"
        @click="selectKind('note')"
      >
        <FileText class="h-3.5 w-3.5" />
        Note
      </button>
    </div>

    <blockquote
      v-if="kind === 'selection' && page.selectionText"
      class="m-0 line-clamp-3 rounded-r-md border-l-2 border-blue-500/80 bg-blue-500/[0.04] py-1.5 pr-2.5 pl-2.5 text-[12px] leading-relaxed text-zinc-600 dark:text-zinc-300"
    >
      {{ page.selectionText }}
    </blockquote>

    <div
      class="overflow-hidden rounded-xl border border-zinc-200/85 bg-zinc-50/40 transition-colors focus-within:border-zinc-400/80 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.02] dark:focus-within:border-white/25 dark:focus-within:bg-white/[0.04]"
    >
      <input
        v-model="title"
        type="text"
        placeholder="Title"
        class="w-full border-b border-zinc-200/65 bg-transparent px-3 py-2 text-[13px] font-medium text-zinc-900 outline-none placeholder:text-zinc-400 dark:border-white/8 dark:text-zinc-100 dark:placeholder:text-zinc-500"
        @input="resetSaved()"
      />
      <textarea
        ref="textarea"
        v-model="noteText"
        rows="2"
        :placeholder="notePlaceholder"
        class="max-h-28 min-h-[56px] w-full resize-none bg-transparent px-3 py-2 text-[12.5px] leading-relaxed text-zinc-800 outline-none placeholder:text-zinc-400 dark:text-zinc-200 dark:placeholder:text-zinc-500"
        @input="resetSaved()"
      />
      <TagsInputRoot
        v-model="tags"
        :max="12"
        :delimiter="/[,\n]/u"
        add-on-blur
        class="flex flex-wrap items-center gap-1 border-t border-zinc-200/60 px-2.5 py-1.5 dark:border-white/8"
        @update:model-value="resetSaved()"
      >
        <Hash class="h-3 w-3 shrink-0 text-zinc-400" />
        <TagsInputItem
          v-for="tag in tags"
          :key="tag"
          :value="tag"
          class="inline-flex items-center gap-1 rounded-md bg-zinc-200/70 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 dark:bg-white/10 dark:text-zinc-200"
        >
          <TagsInputItemText />
          <TagsInputItemDelete class="text-zinc-400 transition hover:text-zinc-700 dark:hover:text-zinc-100">
            <X class="h-2.5 w-2.5" />
          </TagsInputItemDelete>
        </TagsInputItem>
        <TagsInputInput
          placeholder="Add tags…"
          class="min-w-[72px] flex-1 bg-transparent py-0.5 text-[11.5px] text-zinc-700 outline-none placeholder:text-zinc-400 dark:text-zinc-200 dark:placeholder:text-zinc-500"
        />
      </TagsInputRoot>
    </div>

    <div class="flex items-center gap-1.5 pt-0.5">
      <PopupSelect
        v-model="selectedSpaceId"
        :options="spaceOptions"
        label="Destination space"
        placeholder="Inbox"
        trigger-class="max-w-[138px] gap-1.5 px-2.5 font-medium text-zinc-700 dark:text-zinc-200"
        content-class="min-w-[170px]"
        @update:model-value="resetSaved()"
      >
        <template #icon><Folder class="h-3.5 w-3.5 shrink-0 text-zinc-400" /></template>
      </PopupSelect>

      <PopupSelect
        v-if="sections.length > 0"
        v-model="selectedSectionId"
        :options="sectionOptions"
        label="Destination section"
        placeholder="Section"
        trigger-class="max-w-[116px] gap-1 px-2 text-zinc-600 dark:text-zinc-300"
        content-class="min-w-[160px]"
        @update:model-value="resetSaved()"
      >
        <template #icon><Layers class="h-3 w-3 shrink-0 text-zinc-400" /></template>
      </PopupSelect>

      <button
        v-if="saveState === 'saved' && savedTarget?.spaceId"
        type="button"
        class="ml-auto inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-[12px] font-medium text-white shadow-xs transition hover:bg-emerald-700"
        @click="openNode(savedTarget.spaceId, savedTarget.nodeId)"
      >
        <Check class="h-3.5 w-3.5" />
        <span>{{ savedTarget.label }} · Open</span>
        <ArrowUpRight class="h-3.5 w-3.5" />
      </button>

      <button
        v-else
        type="submit"
        :disabled="saveState === 'saving'"
        class="ml-auto inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-[12px] font-medium text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white"
      >
        <Loader2 v-if="saveState === 'saving'" class="h-3.5 w-3.5 animate-spin" />
        <span>{{ buttonLabel }}</span>
        <kbd
          v-if="saveState === 'idle'"
          class="rounded bg-white/15 px-1 py-0.5 font-sans text-[10px] font-normal text-white/80 dark:bg-black/10 dark:text-zinc-700"
        >
          {{ isMac ? "⌘↵" : "Ctrl↵" }}
        </kbd>
      </button>
    </div>
  </form>
</template>
