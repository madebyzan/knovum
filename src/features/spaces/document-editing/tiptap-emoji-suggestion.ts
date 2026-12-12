import { Extension, type Editor, type Range } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Suggestion, type SuggestionKeyDownProps, type SuggestionProps } from "@tiptap/suggestion";
import { shallowRef, type ShallowRef } from "vue";

import { filterEmojiCatalog, type EmojiDescriptor } from "./emoji-catalog";

const EMOJI_PLUGIN_KEY = new PluginKey("spaceEmojiSuggestion");

interface EmojiMenuRect {
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
}

interface EmojiMenuState {
  readonly open: boolean;
  readonly query: string;
  readonly items: readonly EmojiDescriptor[];
  readonly selectedIndex: number;
  readonly rect: EmojiMenuRect | null;
}

export interface EmojiSuggestionController {
  readonly state: Readonly<ShallowRef<EmojiMenuState>>;
  selectIndex: (index: number) => void;
  insertItem: (item: EmojiDescriptor) => void;
  refreshPosition: () => void;
  close: () => void;
  createExtension: () => Extension;
}

const CLOSED_STATE: EmojiMenuState = {
  open: false,
  query: "",
  items: [],
  selectedIndex: 0,
  rect: null,
};

function readRect(clientRect?: (() => DOMRect | null) | null): EmojiMenuRect | null {
  const rect = clientRect?.();
  if (!rect) return null;
  return { left: rect.left, top: rect.top, bottom: rect.bottom };
}

function isEmojiTriggerBoundary(before: string): boolean {
  return before === "" || before === "\n" || /\s/u.test(before);
}

export function createEmojiSuggestionController(): EmojiSuggestionController {
  const state = shallowRef<EmojiMenuState>(CLOSED_STATE);
  let activeProps: SuggestionProps<EmojiDescriptor> | null = null;

  function close() {
    activeProps = null;
    state.value = CLOSED_STATE;
  }

  function updateFromSuggestion(props: SuggestionProps<EmojiDescriptor>) {
    activeProps = props;
    const items = props.items;
    const nextIndex = items.length ? Math.min(state.value.selectedIndex, items.length - 1) : 0;
    state.value = {
      open: true,
      query: props.query,
      items,
      selectedIndex: nextIndex,
      rect: readRect(props.clientRect),
    };
  }

  function refreshPosition() {
    if (!activeProps || !state.value.open) return;
    const rect = readRect(activeProps.clientRect);
    if (rect) state.value = { ...state.value, rect };
  }

  function insertItem(item: EmojiDescriptor) {
    const current = activeProps;
    if (!current) return;
    const { editor, range } = current;
    close();
    editor.chain().focus().deleteRange(range).insertContent(`${item.emoji} `).run();
  }

  function selectIndex(index: number) {
    const length = state.value.items.length;
    if (!length) return;
    const wrapped = ((index % length) + length) % length;
    state.value = { ...state.value, selectedIndex: wrapped };
  }

  function handleKeyDown({ event }: SuggestionKeyDownProps): boolean {
    if (!state.value.open || event.isComposing) return false;
    if (event.key === "Escape") {
      close();
      return true;
    }
    if (!state.value.items.length) return false;
    if (event.key === "ArrowDown") {
      selectIndex(state.value.selectedIndex + 1);
      return true;
    }
    if (event.key === "ArrowUp") {
      selectIndex(state.value.selectedIndex - 1);
      return true;
    }
    if (event.key === "Enter" || event.key === "Tab") {
      const selected = state.value.items[state.value.selectedIndex];
      if (selected) insertItem(selected);
      return true;
    }
    return false;
  }

  function createExtension() {
    return Extension.create({
      name: "spaceEmojiSuggestion",
      addProseMirrorPlugins() {
        return [
          new Plugin({
            props: {
              handleTextInput: (view, from, to, text) => {
                if (text !== "：" || !this.editor.isEditable || this.editor.isActive("codeBlock"))
                  return false;
                const before = view.state.doc.textBetween(Math.max(0, from - 1), from, "\n", "\n");
                if (!isEmojiTriggerBoundary(before)) return false;
                view.dispatch(view.state.tr.insertText(":", from, to));
                return true;
              },
            },
          }),
          Suggestion<EmojiDescriptor>({
            pluginKey: EMOJI_PLUGIN_KEY,
            editor: this.editor,
            char: ":",
            allowSpaces: false,
            allow: ({ editor: instance, state: editorState, range }) => {
              if (!instance.isEditable || instance.isActive("codeBlock")) return false;
              const before = editorState.doc.textBetween(Math.max(0, range.from - 1), range.from, "\n", "\n");
              return isEmojiTriggerBoundary(before);
            },
            items: ({ query }) => [...filterEmojiCatalog(query)],
            command: ({
              editor: instance,
              range,
              props,
            }: {
              editor: Editor;
              range: Range;
              props: EmojiDescriptor;
            }) => {
              close();
              instance.chain().focus().deleteRange(range).insertContent(`${props.emoji} `).run();
            },
            render: () => ({
              onStart: updateFromSuggestion,
              onUpdate: updateFromSuggestion,
              onKeyDown: handleKeyDown,
              onExit: close,
            }),
          }),
        ];
      },
    });
  }

  return {
    state,
    selectIndex,
    insertItem,
    refreshPosition,
    close,
    createExtension,
  };
}
