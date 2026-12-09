import type { InjectionKey } from "vue";

export interface WikiLinkEditorActions {
  readonly openSourcePeek: (nodeId: string) => void;
  readonly dismissPopover: () => void;
  readonly pinPopover: (trigger: HTMLElement, startEditing?: boolean) => void;
}

export const WIKILINK_EDITOR_ACTIONS_KEY: InjectionKey<WikiLinkEditorActions> = Symbol(
  "knovum.spaces.wikilink-editor-actions",
);
