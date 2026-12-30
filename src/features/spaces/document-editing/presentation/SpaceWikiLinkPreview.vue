<script setup lang="ts">
import { ArrowUpRight, FilePlus2, Link2, PanelRight, Pencil, Unlink2 } from "@lucide/vue";
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";

import UiButton from "../../../../shared/ui/UiButton.vue";
import UiIconButton from "../../../../shared/ui/UiIconButton.vue";
import UiInput from "../../../../shared/ui/UiInput.vue";
import { knowledgeObjectIcon, nodeIcon } from "../../canvas/host/presentation/node-icon";
import {
  knowledgeObjectAccent,
  knowledgeObjectStatusDotClass,
  knowledgeObjectTypeLabel,
} from "../../model/knowledge/object-presentation";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { classifyReadableSource } from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import { spaceNodeExcerpt } from "../tiptap-space-references";
import type { WikiLinkPopoverState } from "../use-wikilink-popover";

const props = defineProps<{
  state?: WikiLinkPopoverState | undefined;
  editable: boolean;
  creating?: boolean | undefined;
}>();
const emit = defineEmits<{
  open: [node: SpaceCanvasNode];
  peek: [nodeId: string];
  enterEdit: [];
  cancelEdit: [];
  applyEdit: [payload: { trigger: HTMLElement; targetTitle: string; alias: string | null }];
  createNote: [payload: { trigger: HTMLElement; targetTitle: string }];
  unlink: [trigger: HTMLElement];
  previewEnter: [];
  previewLeave: [];
}>();
const { t } = useI18n();
const store = useSpaceStore();
const titleInput = useTemplateRef<InstanceType<typeof UiInput>>("titleInput");
const aliasInput = useTemplateRef<InstanceType<typeof UiInput>>("aliasInput");

const draftTitle = shallowRef("");
const draftAlias = shallowRef("");

const node = computed(() => {
  const current = props.state;
  if (!current) return undefined;
  if (current.targetNodeId) return store.nodeById.get(current.targetNodeId);
  if (current.linkState === "missing") return undefined;
  return store.uniqueNodeByTitleNorm.get(current.targetTitle.trim().toLowerCase());
});
const effectiveLinkState = computed(() =>
  node.value ? "resolved" : (props.state?.linkState ?? "unresolved"),
);
const canPeek = computed(() => Boolean(node.value && classifyReadableSource(node.value.data)));
const excerpt = computed(() => (node.value ? spaceNodeExcerpt(node.value.data, 220) : ""));
const displayTitle = computed(() => node.value?.data.title.trim() || props.state?.targetTitle || "");
const objectMeta = computed(() => {
  const current = node.value?.data;
  if (!current || current.kind !== "object") return undefined;
  return {
    icon: knowledgeObjectIcon(current.objectTypeId),
    accent: knowledgeObjectAccent(current.objectTypeId),
    typeLabel: knowledgeObjectTypeLabel(current.objectTypeId, t),
    statusLabel: t(`spaces.knowledge.status.labels.${current.status}`),
    statusDotClass: knowledgeObjectStatusDotClass(current.status),
  };
});

watch(
  () => [props.state?.trigger, props.state?.editing] as const,
  async ([, isEditing]) => {
    if (!isEditing || !props.state) return;
    draftTitle.value = displayTitle.value;
    draftAlias.value = props.state.alias ?? "";
    await nextTick();
    (node.value ? aliasInput.value : titleInput.value)?.focus();
  },
  { immediate: true },
);

function handleCancelKey(event: KeyboardEvent) {
  event.stopPropagation();
  event.preventDefault();
  emit("cancelEdit");
}

function submitEdit() {
  if (!props.state) return;
  const nextTitle = draftTitle.value.trim();
  if (!node.value && !nextTitle) return;
  emit("applyEdit", {
    trigger: props.state.trigger,
    targetTitle: node.value ? displayTitle.value : nextTitle,
    alias: draftAlias.value.trim() || null,
  });
}
</script>

<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-100 ease-out"
      enter-from-class="opacity-0"
      leave-active-class="transition-opacity duration-100 ease-in"
      leave-to-class="opacity-0"
    >
      <div
        v-if="state"
        role="dialog"
        data-testid="wikilink-preview"
        :style="state.style"
        class="fixed z-50 w-78 overflow-hidden rounded-panel border border-stroke-strong material-overlay p-2.5 shadow-popover select-none"
        @pointerenter="emit('previewEnter')"
        @pointerleave="emit('previewLeave')"
      >
        <template v-if="state.editing && editable">
          <div class="space-y-2">
            <UiInput
              v-if="!node"
              ref="titleInput"
              v-model="draftTitle"
              class="h-7 text-caption"
              :placeholder="t('spaces.richtext.wikilink.inspector.targetPlaceholder')"
              @commit.prevent="submitEdit"
              @cancel="handleCancelKey"
            />
            <UiInput
              ref="aliasInput"
              v-model="draftAlias"
              class="h-7 text-caption"
              :placeholder="t('spaces.richtext.wikilink.inspector.aliasPlaceholder', { title: displayTitle })"
              @commit.prevent="submitEdit"
              @cancel="handleCancelKey"
            />
            <div class="flex items-center justify-end gap-1.5">
              <UiButton size="sm" variant="ghost" @click="emit('cancelEdit')">
                {{ t("common.cancel") }}
              </UiButton>
              <UiButton
                size="sm"
                variant="primary"
                :disabled="!node && !draftTitle.trim()"
                @click="submitEdit"
              >
                {{ t("common.apply") }}
              </UiButton>
            </div>
          </div>
        </template>

        <template v-else-if="node">
          <div v-if="objectMeta" class="mb-1.5 flex items-center gap-1.5 text-caption-sm">
            <span class="inline-flex items-center gap-1 font-medium text-fg-secondary">
              <component
                :is="objectMeta.icon"
                class="size-3 shrink-0"
                :class="objectMeta.accent.iconClass"
                :stroke-width="1.75"
                aria-hidden="true"
              />
              <span>{{ objectMeta.typeLabel }}</span>
            </span>
            <span aria-hidden="true" class="text-fg-tertiary/45">·</span>
            <span class="inline-flex items-center gap-1 text-fg-tertiary">
              <span
                class="size-1.5 shrink-0 rounded-full"
                :class="objectMeta.statusDotClass"
                aria-hidden="true"
              />
              <span>{{ objectMeta.statusLabel }}</span>
            </span>
          </div>
          <div class="flex min-w-0 items-center gap-2">
            <component
              :is="nodeIcon(node.data.kind)"
              v-if="!objectMeta"
              class="size-3.5 shrink-0 text-fg-tertiary"
              :stroke-width="1.6"
              aria-hidden="true"
            />
            <span
              class="min-w-0 flex-1 text-caption font-medium text-fg-primary"
              :class="objectMeta ? 'line-clamp-2 leading-snug' : 'truncate'"
            >
              {{ displayTitle }}
            </span>
            <span
              v-if="!objectMeta"
              class="shrink-0 rounded-sm bg-surface-control px-1.5 py-0.5 text-caption-sm text-fg-tertiary"
            >
              {{ t(`spaces.nodeTypes.${node.data.kind}`) }}
            </span>
          </div>
          <p
            v-if="excerpt"
            class="mt-1.5 line-clamp-3 text-caption leading-relaxed wrap-break-word text-fg-secondary select-text"
          >
            {{ excerpt }}
          </p>
          <div class="mt-2 flex items-center gap-1 border-t border-stroke-divider pt-2">
            <button
              type="button"
              class="inline-flex h-6 items-center gap-1 rounded-md bg-surface-control px-2 text-caption-sm font-medium text-fg-primary transition-colors duration-100 ease-standard hover:bg-surface-control-hover"
              @click="emit('open', node)"
            >
              <ArrowUpRight class="size-3" :stroke-width="1.75" />
              <span>{{ t("spaces.richtext.wikilink.preview.open") }}</span>
            </button>
            <button
              v-if="canPeek"
              type="button"
              class="inline-flex h-6 items-center gap-1 rounded-md px-2 text-caption-sm font-medium text-fg-secondary transition-colors duration-100 ease-standard hover:bg-surface-control-hover hover:text-fg-primary"
              @click="emit('peek', node.id)"
            >
              <PanelRight class="size-3" :stroke-width="1.6" />
              <span>{{ t("spaces.richtext.wikilink.preview.peek") }}</span>
            </button>
            <div class="flex-1" />
            <UiIconButton
              v-if="editable"
              :label="t('spaces.richtext.wikilink.inspector.editAlias')"
              tooltip
              size="sm"
              @click="emit('enterEdit')"
            >
              <Pencil class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
            <UiIconButton
              v-if="editable"
              :label="t('spaces.richtext.wikilink.inspector.unlink')"
              tooltip
              size="sm"
              class="text-fg-danger"
              @click="emit('unlink', state.trigger)"
            >
              <Unlink2 class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
          </div>
        </template>

        <template v-else>
          <div class="flex min-w-0 items-center gap-2">
            <Link2 class="size-3.5 shrink-0 text-fg-tertiary" :stroke-width="1.6" aria-hidden="true" />
            <span class="min-w-0 flex-1 truncate text-caption font-medium text-fg-primary">
              {{ state.targetTitle }}
            </span>
          </div>
          <p class="mt-1 text-caption-sm text-fg-tertiary">
            {{
              effectiveLinkState === "missing"
                ? t("spaces.richtext.wikilink.missingTooltip", { title: state.targetTitle })
                : t("spaces.richtext.wikilink.unresolvedTooltip")
            }}
          </p>
          <div v-if="editable" class="mt-2 flex items-center gap-1 border-t border-stroke-divider pt-2">
            <button
              type="button"
              :disabled="creating"
              class="inline-flex h-6 items-center gap-1 rounded-md bg-surface-control px-2 text-caption-sm font-medium text-fg-primary transition-colors duration-100 ease-standard hover:bg-surface-control-hover disabled:pointer-events-none disabled:opacity-40"
              @click="emit('createNote', { trigger: state.trigger, targetTitle: state.targetTitle })"
            >
              <FilePlus2 class="size-3 text-fg-accent" :stroke-width="1.75" />
              <span>{{ t("spaces.richtext.wikilink.inspector.createNote") }}</span>
            </button>
            <div class="flex-1" />
            <UiIconButton
              :label="t('spaces.richtext.wikilink.inspector.editLink')"
              tooltip
              size="sm"
              @click="emit('enterEdit')"
            >
              <Pencil class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
            <UiIconButton
              :label="t('spaces.richtext.wikilink.inspector.unlink')"
              tooltip
              size="sm"
              class="text-fg-danger"
              @click="emit('unlink', state.trigger)"
            >
              <Unlink2 class="size-3.5" :stroke-width="1.6" />
            </UiIconButton>
          </div>
        </template>
      </div>
    </Transition>
  </Teleport>
</template>
