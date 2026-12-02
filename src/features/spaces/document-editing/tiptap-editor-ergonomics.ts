import { Extension, type Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

function deleteEmptyTopLevelParagraph(editor: Editor, index: number): boolean {
  const { doc } = editor.state;
  if (doc.childCount <= 1 || index < 0 || index >= doc.childCount) return false;
  const target = doc.child(index);
  if (target.type.name !== "paragraph" || target.content.size > 0) return false;
  let pos = 0;
  for (let i = 0; i < index; i += 1) pos += doc.child(i).nodeSize;
  const tr = editor.state.tr.delete(pos, pos + target.nodeSize);
  const nextPos = Math.min(pos, tr.doc.content.size);
  tr.setSelection(TextSelection.near(tr.doc.resolve(nextPos)));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

function handleEmptyStartBackspace(editor: Editor, onFocusTitle?: () => void): boolean {
  const { empty, $from } = editor.state.selection;
  if (!empty || $from.depth !== 1 || $from.index(0) !== 0 || $from.parentOffset !== 0) return false;
  if ($from.parent.type.name !== "paragraph" || $from.parent.content.size > 0) return false;
  if (deleteEmptyTopLevelParagraph(editor, 0)) return true;
  return onFocusTitle ? (onFocusTitle(), true) : false;
}

function handleEmptyParagraphForwardDelete(editor: Editor): boolean {
  const { empty, $from } = editor.state.selection;
  if (!empty || $from.depth !== 1) return false;
  const index = $from.index(0);
  if (index >= editor.state.doc.childCount - 1) return false;
  return deleteEmptyTopLevelParagraph(editor, index);
}

export function createEditorErgonomicsExtension(onOpenAi?: () => void, onFocusTitle?: () => void) {
  return Extension.create({
    name: "spaceEditorErgonomics",
    priority: 1000,
    addKeyboardShortcuts() {
      return {
        "Mod-j": () => (onOpenAi && this.editor.isEditable ? (onOpenAi(), true) : false),
        ArrowUp: () => {
          const { empty, from } = this.editor.state.selection;
          return onFocusTitle && empty && from <= 1 ? (onFocusTitle(), true) : false;
        },
        Backspace: () => handleEmptyStartBackspace(this.editor, onFocusTitle),
        Delete: () => handleEmptyParagraphForwardDelete(this.editor),
      };
    },
  });
}
