import { usePreferredReducedMotion, useTransition } from "@vueuse/core";
import { computed, toValue, type MaybeRefOrGetter, type Ref } from "vue";

/** The panel clock. `--knovum-panel-motion-*` in tokens.css carries the same values for the CSS fades. */
export const PANEL_MOTION = {
  durationMs: 280,
  easing: [0.2, 0, 0, 1] as [number, number, number, number],
};

interface WorkspaceEdgeState {
  sidebarPinned: MaybeRefOrGetter<boolean>;
  sidebarVisible: MaybeRefOrGetter<boolean>;
  sidebarWidth: MaybeRefOrGetter<number>;
  rightSidebarOpen: MaybeRefOrGetter<boolean>;
  rightSidebarWidth: MaybeRefOrGetter<number>;
}

/** Workspace geometry in whole CSS pixels, measured from the window edge each sidebar belongs to. */
export interface WorkspaceEdges {
  /** Width the leading sidebar reserves in layout; the work area starts here, or at the gutter. */
  leading: number;
  /** Where the leading sidebar's own trailing edge is: pinned and previewing both show it in full. */
  sidebar: number;
  /** Width the trailing sidebar reserves in layout. */
  trailing: number;
}

/**
 * Panel motion as one clock. The motion animates panel *state* - pinned, visible, open - not widths, so a
 * sash drag changes a width with no motion to suspend, and everything that lines up with an edge derives it
 * from the same frame value: the reserved widths, the sidebar's position and the toolbar columns.
 *
 * Edges land on whole CSS pixels. The work area's origin moves with the leading edge, and engines place
 * composited layers (the Konva canvases, the grid) on whole pixels while DOM text keeps the fraction, so a
 * fractional origin shifts card text against its own frame by a different sub-pixel amount every frame. A
 * CSS transition cannot be told to land on pixels; this clock can.
 */
export function useWorkspaceEdges(state: WorkspaceEdgeState): Readonly<Ref<WorkspaceEdges>> {
  const reducedMotion = usePreferredReducedMotion();
  const progress = useTransition(
    [
      () => Number(toValue(state.sidebarPinned)),
      () => Number(toValue(state.sidebarVisible)),
      () => Number(toValue(state.rightSidebarOpen)),
    ],
    {
      duration: PANEL_MOTION.durationMs,
      transition: PANEL_MOTION.easing,
      disabled: computed(() => reducedMotion.value === "reduce"),
    },
  );
  return computed(() => {
    const [pinned, visible, rightOpen] = progress.value;
    return {
      leading: Math.round(toValue(state.sidebarWidth) * pinned),
      sidebar: Math.round(toValue(state.sidebarWidth) * visible),
      trailing: Math.round(toValue(state.rightSidebarWidth) * rightOpen),
    };
  });
}
