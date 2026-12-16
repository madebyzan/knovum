import { useTimeoutFn } from "@vueuse/core";
import { onScopeDispose, shallowRef, type Ref } from "vue";

import type { SpaceEditSnapshot } from "../../model/structure/schema/edit-snapshot";
import {
  sectionDropPreview,
  sectionDropIndex,
  type SectionDropPreview,
} from "../../structure/section-drop-reparent";

interface SectionDropPreviewOptions {
  snapshot(): SpaceEditSnapshot;
  temporarilyExpandedSectionId: Ref<string | undefined>;
}

function sameDropPreview(
  left: SectionDropPreview | undefined,
  right: SectionDropPreview | undefined,
): boolean {
  return left?.sectionId === right?.sectionId && left?.kind === right?.kind;
}

function isCollapsedSection(snapshot: SpaceEditSnapshot, sectionId: string): boolean {
  const layout = sectionDropIndex(snapshot).layouts.get(sectionId);
  return layout?.kind === "section" && layout.collapsed;
}

export function useSectionDropPreview(options: SectionDropPreviewOptions) {
  const state = shallowRef<SectionDropPreview>();
  let pendingExpansionId: string | undefined;
  const expansion = useTimeoutFn(
    (candidate: string) => {
      pendingExpansionId = undefined;
      options.temporarilyExpandedSectionId.value = candidate;
    },
    600,
    { immediate: false },
  );

  function resetExpansion() {
    expansion.stop();
    pendingExpansionId = undefined;
    if (options.temporarilyExpandedSectionId.value !== undefined) {
      options.temporarilyExpandedSectionId.value = undefined;
    }
  }

  function setPreviewState(next: SectionDropPreview | undefined) {
    if (!sameDropPreview(state.value, next)) state.value = next;
  }

  function clear() {
    resetExpansion();
    setPreviewState(undefined);
  }

  function update(rootIds: readonly string[], delta: { x: number; y: number } | undefined) {
    if (!delta) return clear();
    const snapshot = options.snapshot();
    const expandedId = options.temporarilyExpandedSectionId.value;
    const preview = sectionDropPreview(
      { snapshot, rootIds, delta },
      expandedId ? { allowCollapsedSectionId: expandedId } : {},
    );
    if (!preview) return clear();
    setPreviewState(preview);
    if (preview.kind === "leave" || !isCollapsedSection(snapshot, preview.sectionId)) {
      resetExpansion();
      return;
    }
    if (expandedId === preview.sectionId || pendingExpansionId === preview.sectionId) return;
    resetExpansion();
    pendingExpansionId = preview.sectionId;
    expansion.start(preview.sectionId);
  }

  onScopeDispose(clear);
  return { state, clear, update };
}
