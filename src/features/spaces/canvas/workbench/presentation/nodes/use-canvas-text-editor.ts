import type { Editor } from "@tiptap/vue-3";
import { useEventListener } from "@vueuse/core";
import { nextTick, onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../../../foundation/errors/error-format";
import { isDocumentEdit } from "../../../../document-editing/tiptap-edits";
import type { SpaceCanvasTextPayload } from "../../../../model/nodes/capabilities";
import { tiptapContentSchema } from "../../../../model/nodes/schema/content";
import { truncateUtf16 } from "../../../../model/text";
import {
  activateCanvasTextEditor,
  deactivateCanvasTextEditor,
} from "../../../../session/canvas/editor-session";
import { registerSpaceSessionParticipant } from "../../../../session/session-participants";
import { isWithinCanvasTextSurface } from "./canvas-text-surface";

interface CanvasTextEditorOptions {
  id: string;
  data: MaybeRefOrGetter<SpaceCanvasTextPayload>;
  interactive: MaybeRefOrGetter<boolean>;
  persist: (nodeId: string, payload: SpaceCanvasTextPayload) => Promise<void>;
}

export function useCanvasTextEditor(options: CanvasTextEditorOptions) {
  const { t } = useI18n();
  const dirty = shallowRef(false);
  const editing = shallowRef(false);
  const editor = shallowRef<Editor>();
  let editGeneration = 0;
  let detachCommit: (() => void) | undefined;
  let savePromise: Promise<void> | undefined;

  watch(
    () => toValue(options.interactive),
    (interactive) => (interactive ? void beginEditing() : void leaveEditing()),
  );
  const presenceTarget = () => (editing.value && editor.value ? document : null);
  useEventListener(presenceTarget, "pointerdown", leaveWhenOutside, { capture: true });
  useEventListener(presenceTarget, "focusin", leaveWhenOutside);
  onBeforeUnmount(() => {
    editGeneration += 1;
    deactivateCanvasTextEditor(options.id);
    editor.value?.destroy();
    editor.value = undefined;
    detachCommit?.();
  });

  async function beginEditing() {
    if (editing.value || !toValue(options.interactive)) return;
    editing.value = true;
    const generation = ++editGeneration;
    activateCanvasTextEditor(options.id);
    const [{ Editor }, { createCanvasTextExtensions }] = await Promise.all([
      import("@tiptap/vue-3"),
      import("../../../../document-editing/tiptap-extensions"),
    ]);
    if (generation !== editGeneration || !editing.value || !toValue(options.interactive)) return;
    const currentData = toValue(options.data);
    editor.value = new Editor({
      content: currentData.tiptapContent,
      editable: true,
      extensions: createCanvasTextExtensions(
        currentData.kind === "note" ? t("spaces.editor.note.placeholder") : "",
        currentData.kind,
      ),
      editorProps: {
        attributes: { class: "canvas-text-prose w-full outline-none", spellcheck: "true" },
      },
      onUpdate: (update) => {
        if (isDocumentEdit(update)) dirty.value = true;
      },
    });
    detachCommit = registerSpaceSessionParticipant({ commit: save });
    await nextTick();
    editor.value?.commands.focus("end");
  }

  async function save() {
    const instance = editor.value;
    if (savePromise) return savePromise;
    if (!instance || !editing.value) return;
    if (!dirty.value) {
      finishEditing();
      return;
    }
    instance.setEditable(false);
    savePromise = persist(instance);
    try {
      await savePromise;
      finishEditing();
    } catch (error) {
      // The caller is still inside the editor, so a rejected save hands the draft back for a
      // corrected attempt instead of discarding what was typed.
      if (editor.value === instance) instance.setEditable(true);
      throw error;
    } finally {
      savePromise = undefined;
    }
  }

  /**
   * Leaving the editor is not a save decision. The session owns canvas-wide state — the node
   * operation gate and a contenteditable laid over the scene — so it ends with the attempt whatever
   * the attempt reported. A session that outlives the user's presence leaves the canvas looking
   * normal while selection, structure edits and the canvas context menu are all refused in silence.
   */
  async function leaveEditing() {
    try {
      await save();
    } catch {
      // persist() reported it; the session still ends here.
    } finally {
      finishEditing();
    }
  }

  /**
   * The session lasts while the user is on its surface. Editor blur cannot tell: the selection bar
   * and the menus it opens take focus while they are used, and switching to another app blurs the
   * editor without the user leaving it. A press or a focus that lands off the surface does.
   */
  function leaveWhenOutside(event: Event) {
    if (!isWithinCanvasTextSurface(options.id, event.target)) void leaveEditing();
  }

  async function persist(instance: Editor) {
    try {
      const plainText = instance.getText({ blockSeparator: "\n" });
      const tiptapContent = tiptapContentSchema.parse(instance.getJSON());
      const currentData = toValue(options.data);
      const data: SpaceCanvasTextPayload = {
        ...currentData,
        title:
          truncateUtf16(plainText.trim().split(/\r?\n/u, 1)[0] ?? "", 80) ||
          t(`spaces.editor.${currentData.kind}.new`),
        plainText,
        tiptapContent,
      };
      await options.persist(options.id, data);
    } catch (error) {
      toast.error(getErrorMessage(error));
      throw error;
    }
  }

  function finishEditing() {
    editGeneration += 1;
    const instance = editor.value;
    editing.value = false;
    dirty.value = false;
    deactivateCanvasTextEditor(options.id);
    editor.value = undefined;
    detachCommit?.();
    detachCommit = undefined;
    instance?.destroy();
  }

  /** Escape discards the draft; the session ends the same way every other exit ends. */
  return { beginEditing, cancelEditing: finishEditing, editing, editor, save };
}
