import { pickBy } from "es-toolkit";
import { toValue, type MaybeRefOrGetter } from "vue";

import { i18n } from "../../../../../foundation/i18n/instance";
import { canvasAppearanceUpdate } from "../../../canvas/core/schema/document";
import type {
  CanvasSelectionProductState,
  SelectedSection,
} from "../../../canvas/host/presentation/selection/selection-product-state";
import type { ContentFillPreset } from "../../../model/structure/schema/content-appearance";
import { useSpaceStore } from "../../../session/space-store";
import type { SectionSize } from "./section-frame-size";

type SectionLayoutSwitches = Partial<Pick<SelectedSection, "autoLayout" | "aspectLocked">>;

interface CanvasStructureSelectionActionsInput {
  state: MaybeRefOrGetter<CanvasSelectionProductState>;
  run: (operation: () => Promise<unknown>) => void;
}

export function createCanvasStructureSelectionActions({ state, run }: CanvasStructureSelectionActionsInput) {
  const store = useSpaceStore();

  function createSection() {
    run(() =>
      store.executeSpaceEdit({
        kind: "section.wrap-selection",
        sectionId: crypto.randomUUID(),
        title: i18n.global.t("spaces.canvas.sections.untitled"),
        rootIds: toValue(state).structureNodeIds,
      }),
    );
  }

  function createGroup() {
    run(() =>
      store.executeSpaceEdit({
        kind: "group.create",
        groupId: crypto.randomUUID(),
        rootIds: toValue(state).structureNodeIds,
        title: i18n.global.t("spaces.canvas.groups.untitled"),
      }),
    );
  }

  function dissolveGroup() {
    run(() => store.executeSpaceEdit({ kind: "group.dissolve", rootIds: toValue(state).structureNodeIds }));
  }

  function fitSection() {
    const currentState = toValue(state);
    const section = currentState.section;
    if (section && currentState.canFitSection)
      run(() => store.executeSpaceEdit({ kind: "section.fit", structureNodeId: section.id }));
  }

  function toggleSectionCollapsed() {
    const section = toValue(state).section;
    if (!section) return;
    run(() =>
      store.executeSpaceEdit({
        kind: "section.set-collapsed",
        structureNodeId: section.id,
        collapsed: !section.collapsed,
      }),
    );
  }

  /** The selected Section, when the selection lets it be edited. */
  function editableSection() {
    const currentState = toValue(state);
    return currentState.canEditSection ? currentState.section : undefined;
  }

  function dissolveSection() {
    const section = editableSection();
    if (section) run(() => store.executeSpaceEdit({ kind: "section.dissolve", structureNodeId: section.id }));
  }

  /** The Section's own layout switches; only the ones that change are sent. */
  function updateSectionLayout(update: SectionLayoutSwitches) {
    const section = editableSection();
    if (!section) return;
    const changed = pickBy(update, (value, key) => section[key] !== value);
    if (Object.keys(changed).length)
      run(() =>
        store.executeSpaceEdit({ kind: "section.update-layout", structureNodeId: section.id, ...changed }),
      );
  }

  /** A preset fill, or none to show the canvas panel behind the Section. */
  function setSectionFill(fill: ContentFillPreset | undefined) {
    const section = editableSection();
    if (!section || section.appearance.fill === fill) return;
    const appearance = { ...section.appearance, customFill: undefined, fill };
    run(() =>
      store.executeSpaceEdit({
        kind: "section.update-layout",
        structureNodeId: section.id,
        appearance: canvasAppearanceUpdate(appearance),
      }),
    );
  }

  function resizeSection(size: SectionSize) {
    const section = editableSection();
    if (!section) return;
    const { frame } = section;
    if (frame.width === size.width && frame.height === size.height) return;
    run(() =>
      store.executeSpaceEdit({
        kind: "section.resize-frame",
        structureNodeId: section.id,
        frame: { x: frame.x, y: frame.y, ...size },
      }),
    );
  }

  return {
    createGroup,
    createSection,
    dissolveGroup,
    dissolveSection,
    fitSection,
    resizeSection,
    updateSectionLayout,
    setSectionFill,
    toggleSectionCollapsed,
  };
}
