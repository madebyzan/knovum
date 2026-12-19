import { Extension, type Editor, type Range } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import {
  exitSuggestion,
  Suggestion,
  type SuggestionKeyDownProps,
  type SuggestionProps,
} from "@tiptap/suggestion";
import { shallowRef, type ShallowRef } from "vue";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../foundation/errors/error-format";
import type { SpaceCanvasNode } from "../model/nodes/canvas-node";
import type { WikiLinkAttrs } from "../rich-text/tiptap-wikilink";
import {
  buildWikiLinkSuggestionItems,
  parseWikiLinkSuggestionQuery,
  type WikiLinkSuggestionItem,
} from "./wikilink-suggestion-options";

export { buildWikiLinkSuggestionItems, parseWikiLinkSuggestionQuery, type WikiLinkSuggestionItem };

const WIKILINK_PLUGIN_KEY = new PluginKey("spaceWikiLinkSuggestion");

interface WikiLinkMenuRect {
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
}

interface WikiLinkMenuState {
  readonly open: boolean;
  readonly query: string;
  readonly alias: string | null;
  readonly items: readonly WikiLinkSuggestionItem[];
  readonly selectedIndex: number;
  readonly rect: WikiLinkMenuRect | null;
}

interface WikiLinkSuggestionCallbacks {
  readonly getNodes: () => readonly SpaceCanvasNode[];
  readonly getCurrentNodeId: () => string | undefined;
  readonly createMarkdownNode: (title: string) => Promise<SpaceCanvasNode | undefined>;
}

export interface WikiLinkSuggestionController {
  readonly state: Readonly<ShallowRef<WikiLinkMenuState>>;
  selectIndex: (index: number) => void;
  executeSelected: () => void;
  executeItem: (item: WikiLinkSuggestionItem) => void;
  refreshPosition: () => void;
  close: () => void;
  attachCallbacks: (callbacks: WikiLinkSuggestionCallbacks) => void;
  createExtension: () => Extension;
}

const CLOSED_STATE: WikiLinkMenuState = {
  open: false,
  query: "",
  alias: null,
  items: [],
  selectedIndex: 0,
  rect: null,
};

function readRect(clientRect?: (() => DOMRect | null) | null): WikiLinkMenuRect | null {
  const rect = clientRect?.();
  if (!rect) return null;
  return { left: rect.left, top: rect.top, bottom: rect.bottom };
}

function insertWikiLinkNode(editor: Editor, range: Range, attrs: WikiLinkAttrs) {
  editor.chain().focus().deleteRange(range).insertWikiLink(attrs).run();
}

function readRangeText(editor: Editor, range: Range): string | null {
  if (range.from < 0 || range.to > editor.state.doc.content.size) return null;
  return editor.state.doc.textBetween(range.from, range.to, "\n", "\n");
}

function commitCreatedWikiLink(
  editor: Editor,
  range: Range,
  expectedTrigger: string | null,
  attrs: WikiLinkAttrs,
) {
  if (expectedTrigger !== null && readRangeText(editor, range) === expectedTrigger) {
    insertWikiLinkNode(editor, range, attrs);
    return;
  }
  editor.chain().focus().insertWikiLink(attrs).run();
}

function handleCjkTriggerInput(editor: Editor, from: number, to: number, text: string) {
  if (!editor.isEditable || editor.isActive("codeBlock") || editor.isActive("code")) return false;
  const { view } = editor;
  if (text === "【【") {
    view.dispatch(view.state.tr.insertText("[[", from, to));
    return true;
  }
  if (text === "【" && from > 0 && view.state.doc.textBetween(from - 1, from, "\n", "\n") === "【") {
    view.dispatch(view.state.tr.insertText("[[", from - 1, to));
    return true;
  }
  return false;
}

export function createWikiLinkSuggestionController(): WikiLinkSuggestionController {
  const state = shallowRef<WikiLinkMenuState>(CLOSED_STATE);
  let activeProps: SuggestionProps<WikiLinkSuggestionItem> | null = null;
  let creating = false;
  let callbacks: WikiLinkSuggestionCallbacks = {
    getNodes: () => [],
    getCurrentNodeId: () => undefined,
    createMarkdownNode: async () => undefined,
  };

  function close() {
    activeProps = null;
    state.value = CLOSED_STATE;
  }

  function updateFromSuggestion(props: SuggestionProps<WikiLinkSuggestionItem>) {
    const queryChanged = state.value.query !== props.query;
    activeProps = props;
    const { alias } = parseWikiLinkSuggestionQuery(props.query);
    const items = props.items;
    const nextIndex =
      queryChanged || !items.length ? 0 : Math.min(state.value.selectedIndex, items.length - 1);
    state.value = {
      open: true,
      query: props.query,
      alias,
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

  async function insertCreatedWikilink(editor: Editor, range: Range, title: string, alias: string | null) {
    if (creating) return;
    creating = true;
    const expectedTrigger = readRangeText(editor, range);
    try {
      const created = await callbacks.createMarkdownNode(title);
      if (!created || editor.isDestroyed) return;
      commitCreatedWikiLink(editor, range, expectedTrigger, {
        targetNodeId: created.id,
        targetTitle: created.data.title.trim() || title,
        alias,
      });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      creating = false;
    }
  }

  function runItem(
    editor: Editor,
    range: Range,
    item: WikiLinkSuggestionItem,
    rawQuery = activeProps?.query ?? state.value.query,
  ) {
    const { alias } = parseWikiLinkSuggestionQuery(rawQuery);
    close();
    if (item.kind === "node") {
      insertWikiLinkNode(editor, range, { targetNodeId: item.nodeId, targetTitle: item.title, alias });
      return;
    }
    void insertCreatedWikilink(editor, range, item.targetTitle, item.alias ?? alias);
  }

  function executeItem(item: WikiLinkSuggestionItem) {
    if (activeProps) runItem(activeProps.editor, activeProps.range, item, activeProps.query);
  }

  function executeSelected() {
    const item = state.value.items[state.value.selectedIndex];
    if (item) executeItem(item);
  }

  function selectIndex(index: number) {
    const length = state.value.items.length;
    if (!length) return;
    state.value = { ...state.value, selectedIndex: ((index % length) + length) % length };
  }

  function handleKeyDown({ event, view }: SuggestionKeyDownProps): boolean {
    if (!state.value.open || event.isComposing || event.keyCode === 229) return false;
    if (event.key === "Escape") {
      exitSuggestion(view, WIKILINK_PLUGIN_KEY);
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
      executeSelected();
      return true;
    }
    return false;
  }

  function createExtension() {
    return Extension.create({
      name: "spaceWikiLinkSuggestion",
      addProseMirrorPlugins() {
        return [
          new Plugin({
            props: {
              handleTextInput: (_view, from, to, text) => handleCjkTriggerInput(this.editor, from, to, text),
            },
          }),
          Suggestion<WikiLinkSuggestionItem>({
            pluginKey: WIKILINK_PLUGIN_KEY,
            editor: this.editor,
            char: "[[",
            allowSpaces: true,
            allow: ({ editor: instance, range, state: editorState }) => {
              if (!instance.isEditable || instance.isActive("codeBlock") || instance.isActive("code"))
                return false;
              const raw = editorState.doc.textBetween(range.from, range.to, "\n", "\n");
              return !raw.includes("]]") && !raw.includes("\n");
            },
            items: ({ query }) => [
              ...buildWikiLinkSuggestionItems(callbacks.getNodes(), query, callbacks.getCurrentNodeId()),
            ],
            command: ({ editor: instance, range, props: item }) => runItem(instance, range, item),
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
    executeSelected,
    executeItem,
    refreshPosition,
    close,
    attachCallbacks(next) {
      callbacks = next;
    },
    createExtension,
  };
}
