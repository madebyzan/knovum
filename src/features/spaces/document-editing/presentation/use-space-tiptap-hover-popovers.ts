import { provide, watch, type Ref } from "vue";

import { useCitationHover } from "../../canvas/host/citations/use-citation-hover";
import type { GroundedCitation } from "../../model/knowledge/schema/grounded-citation";
import type { MindMapViewMode } from "../../model/mind-map/document";
import { classifyReadableSource } from "../../session/source-reader-target";
import { useSpaceStore } from "../../session/space-store";
import { useWikiLinkPopover } from "../use-wikilink-popover";
import { WIKILINK_EDITOR_ACTIONS_KEY } from "../wikilink-editor-actions";

interface HoverOptions {
  readonly active: Ref<boolean>;
  readonly sourceMode: Ref<boolean>;
  readonly viewMode: Ref<MindMapViewMode>;
  readonly groundedCitations: Ref<readonly GroundedCitation[]>;
  readonly openWikiLinkSource: (nodeId: string, pane: "read" | "info") => void;
}

export function useSpaceTiptapHoverPopovers(options: HoverOptions) {
  const store = useSpaceStore();
  const citationHover = useCitationHover(options.groundedCitations);
  const wikilinkPopover = useWikiLinkPopover();

  watch([options.active, options.sourceMode, options.viewMode], ([visible, inSource, mode]) => {
    if (!visible || inSource || mode !== "document") {
      citationHover.dismiss();
      wikilinkPopover.dismiss();
    }
  });

  function openWikiLinkPeek(nodeId: string) {
    const target = store.nodeById.get(nodeId);
    const pane = target && classifyReadableSource(target.data) ? "read" : "info";
    options.openWikiLinkSource(nodeId, pane);
  }

  provide(WIKILINK_EDITOR_ACTIONS_KEY, {
    openSourcePeek: openWikiLinkPeek,
    dismissPopover: wikilinkPopover.dismiss,
    pinPopover: wikilinkPopover.pinForElement,
  });

  function handlePointerOver(event: PointerEvent) {
    citationHover.onBodyPointerOver(event);
    wikilinkPopover.onBodyPointerOver(event);
  }

  function handlePointerOut(event: PointerEvent) {
    citationHover.onBodyPointerOut(event);
    wikilinkPopover.onBodyPointerOut(event);
  }

  return {
    citationHover,
    wikilinkPopover,
    openWikiLinkPeek,
    handlePointerOver,
    handlePointerOut,
  };
}
