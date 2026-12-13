import { ArrowUpRight, Languages, LocateFixed, MousePointerClick, Pencil } from "@lucide/vue";
import { computed, toValue, type MaybeRefOrGetter } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

import { getErrorMessage } from "../../../../foundation/errors/error-format";
import { openSpaceAsset, openSpaceAssetAtLocation } from "../../assets/asset-operations";
import type { KnowledgeLocator } from "../../model/knowledge/schema/chunk";
import type { SpaceCanvasNode } from "../../model/nodes/canvas-node";
import { isSpaceManagedAssetPayload } from "../../model/nodes/capabilities";
import { getCanvasEditorSession } from "../../session/canvas/editor-session";
import { revealSpaceNode } from "../../session/canvas/selection-actions";
import { useSpaceStore } from "../../session/space-store";
import { isTranslatableNode } from "../../translation/translatable-node";
import { useNodeTranslationSessionStore } from "../../translation/translation-session-store";

interface ReaderHeaderMenuOptions {
  node: MaybeRefOrGetter<SpaceCanvasNode>;
  followsSelection: MaybeRefOrGetter<boolean>;
  locator: MaybeRefOrGetter<KnowledgeLocator | undefined>;
  onToggleFollow: () => void;
}

/** Builds the Source Reader overflow menu items and handles external app open and edit routing. */
export function useReaderHeaderMenu(options: ReaderHeaderMenuOptions) {
  const { t } = useI18n();
  const store = useSpaceStore();
  const translationSession = useNodeTranslationSessionStore();

  async function openExternally() {
    const payload = toValue(options.node).data;
    if (!isSpaceManagedAssetPayload(payload)) return;
    try {
      const loc = toValue(options.locator);
      const supportsJump =
        loc &&
        (loc.location.kind === "word" || loc.location.kind === "slides" || loc.location.kind === "sheet");
      if (supportsJump) await openSpaceAssetAtLocation(payload.assetPath, loc);
      else await openSpaceAsset(payload.assetPath);
    } catch (error) {
      toast.error(getErrorMessage(error));
    }
  }

  function openEditor() {
    const node = toValue(options.node);
    const locator = toValue(options.locator);
    if (!locator) {
      void store.openDocumentEditor(node.id);
      return;
    }
    void store.openEditorAtSource({ nodeId: node.id, nodeTitle: node.data.title, locator });
  }

  function openTranslation() {
    const node = toValue(options.node);
    if (store.readerFocusMode) store.toggleReaderFocusMode();
    getCanvasEditorSession().selectNodes([node.id]);
    revealSpaceNode(node.id);
    translationSession.open(node.id);
  }

  return computed(() => {
    const node = toValue(options.node);
    const payload = node.data;
    const isAsset = isSpaceManagedAssetPayload(payload);
    const isEditableDoc = payload.kind === "note" || payload.kind === "markdown";
    const canTranslate = isTranslatableNode(node);
    return [
      {
        id: "follow-selection",
        label: t("spaces.inspector.reader.followSelection"),
        icon: MousePointerClick,
        checked: toValue(options.followsSelection),
        onSelect: options.onToggleFollow,
      },
      { id: "sep-1", separator: true },
      {
        id: "reveal",
        label: t("spaces.canvas.revealInCanvas"),
        icon: LocateFixed,
        onSelect: () => revealSpaceNode(node.id),
      },
      ...(isEditableDoc ? [{ id: "edit", label: t("common.edit"), icon: Pencil, onSelect: openEditor }] : []),
      ...(canTranslate
        ? [
            {
              id: "translate",
              label: t("spaces.translation.action"),
              icon: Languages,
              onSelect: openTranslation,
            },
          ]
        : []),
      ...(isAsset
        ? [
            {
              id: "open-external",
              label: t("spaces.importExport.openExternally"),
              icon: ArrowUpRight,
              onSelect: () => void openExternally(),
            },
          ]
        : []),
    ];
  });
}
