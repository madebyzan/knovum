import type { EditorOptions } from "@tiptap/core";
import { Editor, useEditor } from "@tiptap/vue-3";
import { useDebounceFn } from "@vueuse/core";
import { storeToRefs } from "pinia";
import { nextTick, onBeforeUnmount, shallowRef, watch, type MaybeRefOrGetter, type Ref } from "vue";
import { useI18n } from "vue-i18n";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import { toast } from "../../../shared/ui/toast";
import type { SpaceEditorPayload } from "../model/nodes/capabilities";
import { useSpaceStore } from "../session/space-store";
import type { SpaceEditorTab } from "../session/workbench-tab";
import { useDocumentSessionStore } from "./document-session-store";
import { isDocumentEdit } from "./tiptap-edits";
import { createSpaceTiptapExtensions, type SpaceTiptapExtensionExtras } from "./tiptap-extensions";
import { revealKnowledgeInEditor } from "./tiptap-locator";
import { spaceTiptapHeadings } from "./tiptap-outline";
import { createTiptapTextStatistics } from "./tiptap-text-statistics";
import { useDocumentSave } from "./use-document-save";
import { useEditorCitations } from "./use-editor-citations";
import { useHeadingNavigation } from "./use-heading-navigation";

export function useSpaceTiptapEditor(
  tab: SpaceEditorTab,
  active: Ref<boolean>,
  scrollRoot: MaybeRefOrGetter<HTMLElement | null>,
  extras: SpaceTiptapExtensionExtras = {},
) {
  const store = useSpaceStore();
  const { editorLocateRequest } = storeToRefs(store);
  const { t } = useI18n();
  const session = useDocumentSessionStore().sessions.get(tab.id);
  if (!session) throw new Error("Document session is unavailable");
  const editorNode = session.node;
  const citations = useEditorCitations(session, active);
  const statistics = createTiptapTextStatistics();
  const headings = shallowRef<ReturnType<typeof spaceTiptapHeadings>>([]);

  const derive = useDebounceFn(() => {
    const instance = editor.value;
    if (!instance || instance.isDestroyed) return;
    statistics.update(instance.getText());
    headings.value = spaceTiptapHeadings(instance);
  }, 200);
  const editorOptions: Partial<EditorOptions> = {
    editable: !session.error.value,
    extensions: createSpaceTiptapExtensions(
      t("spaces.editor.placeholder"),
      (error) =>
        toast.error(t("spaces.richtext.image.uploadFailed"), { description: getErrorMessage(error) }),
      citations.openCitationIndex,
      extras,
    ),
    ...editorContent(editorNode.value.data),
    editorProps: { attributes: { class: "space-tiptap-prose", spellcheck: "true" } },
    onCreate: ({ editor: instance }) => {
      if (active.value) instance.commands.focus("start");
      void derive();
    },
    onUpdate: (update) => {
      if (!isDocumentEdit(update)) return;
      session.state.revision.value += 1;
      void derive();
    },
  };
  const editor = useEditor(editorOptions);
  const saving = useDocumentSave(session, editor, active);
  watch(
    [session.error, saving.suspended, editor],
    ([error, suspended]) => {
      const nextEditable = !error && !suspended;
      if (editor.value && editor.value.isEditable !== nextEditable) {
        editor.value.setEditable(nextEditable);
      }
    },
    { immediate: true },
  );
  // Release focus in O(1) when hidden without toggling `setEditable`, which re-walks every ProseMirror NodeView.
  watch(active, (visible) => {
    if (!visible && editor.value?.isFocused) editor.value.commands.blur();
  });
  watch(session.contentVersion, () => {
    const previous = editor.value;
    editor.value = new Editor({ ...editorOptions, ...editorContent(editorNode.value.data) });
    previous?.destroy();
    session.state.persistedRevision.value = session.state.revision.value;
    void derive();
  });
  watch(
    [editorLocateRequest, active, editor],
    ([request, visible, instance]) => {
      if (!visible || !request || request.nodeId !== tab.nodeId || !instance) return;
      void nextTick(() => {
        if (active.value) revealKnowledgeInEditor(instance, request.locator);
      });
    },
    { immediate: true },
  );
  const navigation = useHeadingNavigation(
    scrollRoot,
    () => editor.value,
    () => headings.value,
  );
  onBeforeUnmount(() => {
    derive.cancel();
    statistics.dispose();
  });
  return {
    ...navigation,
    ...saving,
    editor,
    editorNode,
    groundedCitations: citations.groundedCitations,
    headings,
    isGroundedMarkdownDocument: citations.isGroundedMarkdownDocument,
    openGroundedCitation: citations.openGroundedCitation,
    openWikiLinkSource: citations.openWikiLinkSource,
    openNestedSource: citations.openNestedSource,
    stepSourceHistory: citations.stepSourceHistory,
    jumpSourceHistory: citations.jumpSourceHistory,
    updateSourceViewState: citations.updateSourceViewState,
    sourceReadingTarget: citations.sourceReadingTarget,
    sourceHistory: citations.sourceHistory,
    sourceHistoryIndex: citations.sourceHistoryIndex,
    closeSourceReading: citations.closeSourceReading,
    error: session.error,
    title: session.state.title,
    characterCount: statistics.characterCount,
    wordCount: statistics.wordCount,
  };
}

function editorContent(data: SpaceEditorPayload) {
  if (data.tiptapContent) return { content: data.tiptapContent };
  return data.kind === "markdown" ? { content: data.text, contentType: "markdown" as const } : {};
}
