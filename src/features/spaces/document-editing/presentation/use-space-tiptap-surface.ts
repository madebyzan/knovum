import type { Editor } from "@tiptap/vue-3";
import { useDebounceFn, useStorage } from "@vueuse/core";
import { computed, inject, onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { workspaceRightSidebarKey } from "../../../../shared/contracts/workspace-right-sidebar";
import type { MarkdownCitations } from "../../../../shared/rich-content/markdown/renderer";
import { toast } from "../../../../shared/ui/toast";
import { exportSpaceMarkdown } from "../../assets/export/text";
import { cleanSerializedMarkdown } from "../../assets/markdown-document";
import { createContextDock } from "../../canvas/host/use-context-dock";
import { unescapeCitationMarkers } from "../../model/knowledge/citation-markers";
import { findGroundedCitation } from "../../model/knowledge/grounded-citation";
import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import type { MindMapViewMode } from "../../model/mind-map/document";
import { registerActiveDocumentInsertTarget } from "../../session/active-surface-context";
import { useSpaceStore } from "../../session/space-store";
import { registerDocumentEditCommands } from "../document-edit-commands";
import type { SpaceTiptapWritingTools } from "../use-space-tiptap-writing-tools";

const VIEW_PREFS_KEY = "knovum.editor.viewPreferences";

interface EditorViewPreferences {
  showToolbar: boolean;
  fullWidth: boolean;
}

interface SurfaceDocument {
  readonly editor: MaybeRefOrGetter<Editor | undefined>;
  readonly editorNode: MaybeRefOrGetter<{ readonly id: string; readonly data: { readonly kind: string } }>;
  readonly title: MaybeRefOrGetter<string>;
  readonly error: MaybeRefOrGetter<unknown>;
  readonly suspended: MaybeRefOrGetter<boolean>;
  readonly headings: MaybeRefOrGetter<readonly unknown[]>;
  readonly groundedCitations: MaybeRefOrGetter<readonly GroundedCitation[]>;
  readonly openGroundedCitation: (citation: GroundedCitation) => void;
  readonly persist: () => Promise<void>;
  readonly isGroundedMarkdownDocument: () => Promise<boolean>;
}

interface SurfaceOptions {
  readonly active: MaybeRefOrGetter<boolean>;
  readonly doc: SurfaceDocument;
  readonly writing: SpaceTiptapWritingTools;
  readonly onFind: () => void;
  readonly onFocusOutline: () => void;
}

export function useSpaceTiptapSurface(options: SurfaceOptions) {
  const { doc } = options;
  const store = useSpaceStore();
  const { t } = useI18n();
  const rightSidebar = inject(workspaceRightSidebarKey, undefined);
  const dock = rightSidebar ? createContextDock(rightSidebar) : undefined;

  const viewPrefs = useStorage<EditorViewPreferences>(
    VIEW_PREFS_KEY,
    { showToolbar: true, fullWidth: false },
    undefined,
    { mergeDefaults: true },
  );
  const showToolbar = computed({
    get: () => viewPrefs.value.showToolbar,
    set: (value: boolean) => {
      viewPrefs.value = { ...viewPrefs.value, showToolbar: value };
    },
  });
  const fullWidth = computed({
    get: () => viewPrefs.value.fullWidth,
    set: (value: boolean) => {
      viewPrefs.value = { ...viewPrefs.value, fullWidth: value };
    },
  });
  const viewMode = shallowRef<MindMapViewMode>("document");
  const mindMapMounted = shallowRef(false);
  const editorRevision = shallowRef(0);
  const sourceMode = shallowRef(false);
  const sourceDraft = shallowRef("");
  let sourceSnapshot = "";

  function bumpEditorRevision() {
    editorRevision.value += 1;
  }

  watch(
    () => toValue(doc.editor),
    (instance, _previous, onCleanup) => {
      if (!instance) return;
      instance.on("update", bumpEditorRevision);
      onCleanup(() => instance.off("update", bumpEditorRevision));
    },
    { immediate: true },
  );

  function setViewMode(nextMode: MindMapViewMode) {
    if (viewMode.value === nextMode) return;
    if (nextMode === "mind-map") {
      mindMapMounted.value = true;
      if (sourceMode.value) {
        syncSourceDebounced.cancel();
        syncSourceToEditor();
        sourceMode.value = false;
      }
      options.writing.discard();
    }
    viewMode.value = nextMode;
  }

  const mindMapCitations = computed<MarkdownCitations>(() => {
    const list = toValue(doc.groundedCitations);
    return list.length ? new Map(list.map((item) => [item.index, item.state === "current"])) : "preview";
  });

  function readEditorMarkdown(): string {
    const instance = toValue(doc.editor);
    if (!instance || instance.isDestroyed) return "";
    return cleanSerializedMarkdown(unescapeCitationMarkers(instance.getMarkdown()));
  }

  function openMindMapCitation(index: number) {
    const citation = findGroundedCitation(toValue(doc.groundedCitations), index);
    if (citation) doc.openGroundedCitation(citation);
  }

  function syncSourceToEditor() {
    const instance = toValue(doc.editor);
    if (!sourceMode.value || !instance || instance.isDestroyed || sourceDraft.value === sourceSnapshot)
      return;
    instance.commands.setContent(sourceDraft.value, { contentType: "markdown" });
    sourceSnapshot = sourceDraft.value;
  }

  const syncSourceDebounced = useDebounceFn(() => syncSourceToEditor(), 500);

  watch(sourceDraft, () => {
    if (sourceMode.value && sourceDraft.value !== sourceSnapshot) void syncSourceDebounced();
  });

  watch(
    () => toValue(options.active),
    (visible) => {
      if (visible || !sourceMode.value) return;
      syncSourceDebounced.cancel();
      syncSourceToEditor();
      void doc.persist();
    },
  );

  onBeforeUnmount(() => {
    syncSourceDebounced.cancel();
    syncSourceToEditor();
  });

  function toggleSourceMode() {
    const instance = toValue(doc.editor);
    if (!instance || toValue(doc.editorNode).data.kind !== "markdown") return;
    if (!sourceMode.value) {
      options.writing.discard();
      sourceDraft.value = cleanSerializedMarkdown(unescapeCitationMarkers(instance.getMarkdown()));
      sourceSnapshot = sourceDraft.value;
      sourceMode.value = true;
      return;
    }
    syncSourceDebounced.cancel();
    syncSourceToEditor();
    sourceMode.value = false;
  }

  async function persistDocument() {
    syncSourceDebounced.cancel();
    syncSourceToEditor();
    await doc.persist();
  }

  async function askInChat(quote?: string) {
    if (!dock || !store.activeSpaceId) return;
    await persistDocument();
    const trimmed = quote?.trim();
    dock.openAsk("selection", {
      nodeIds: [toValue(doc.editorNode).id],
      ...(trimmed ? { quote: trimmed } : {}),
    });
  }

  function insertMarkdownFromSidebar(markdown: string): boolean {
    const trimmed = markdown.trim();
    if (!trimmed) return false;
    if (sourceMode.value) {
      const before = sourceDraft.value.trimEnd();
      sourceDraft.value = before ? `${before}\n\n${trimmed}` : trimmed;
      syncSourceToEditor();
      return true;
    }
    const instance = toValue(doc.editor);
    if (!instance || instance.isDestroyed) return false;
    return instance.chain().focus().insertContent(trimmed, { contentType: "markdown" }).run();
  }

  async function exportMarkdown() {
    const instance = toValue(doc.editor);
    if (!instance) return;
    try {
      await persistDocument();
      const stripCitations = await doc.isGroundedMarkdownDocument();
      const markdown = cleanSerializedMarkdown(unescapeCitationMarkers(instance.getMarkdown()));
      if (await exportSpaceMarkdown(toValue(doc.title), markdown, { stripCitations }))
        toast.success(t("spaces.importExport.export.completed"));
    } catch (caught) {
      toast.error(getErrorMessage(caught));
    }
  }

  watch(
    [
      () => toValue(doc.editor),
      () => toValue(doc.editorNode).id,
      () => toValue(options.active),
      () => toValue(doc.error),
      () => toValue(doc.suspended),
      viewMode,
    ],
    ([instance, nodeId, active, error, suspended, mode], _previous, cleanup) => {
      if (!instance || !active || error || suspended || mode !== "document") return;
      const unregisterCommands = registerDocumentEditCommands({
        canUndo: () => instance.can().undo(),
        canRedo: () => instance.can().redo(),
        undo: () => void instance.commands.undo(),
        redo: () => void instance.commands.redo(),
        find: options.onFind,
        hasOutline: () => toValue(doc.headings).length > 0 && !sourceMode.value,
        focusOutline: options.onFocusOutline,
        save: persistDocument,
      });
      const unregisterInsert = registerActiveDocumentInsertTarget({
        nodeId,
        getTitle: () => toValue(doc.title).trim() || titlePlaceholder.value,
        insertMarkdown: insertMarkdownFromSidebar,
      });
      cleanup(() => {
        unregisterCommands();
        unregisterInsert();
      });
    },
    { immediate: true },
  );

  const readOnly = computed(() => Boolean(toValue(doc.error)) || toValue(doc.suspended));
  const titlePlaceholder = computed(() =>
    toValue(doc.editorNode).data.kind === "note"
      ? t("spaces.editor.note.new")
      : t("spaces.editor.markdown.untitled"),
  );

  return {
    showToolbar,
    fullWidth,
    viewMode,
    mindMapMounted,
    editorRevision,
    mindMapCitations,
    sourceMode,
    sourceDraft,
    readOnly,
    titlePlaceholder,
    setViewMode,
    readEditorMarkdown,
    openMindMapCitation,
    toggleSourceMode,
    persistDocument,
    askInChat,
    exportMarkdown,
  };
}
