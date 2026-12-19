/** The panel clock. `--knovum-panel-motion-*` in tokens.css carries the same values for the CSS fades. */
export const PANEL_MOTION = {
  durationMs: 240,
  easing: [0.2, 0, 0, 1] as [number, number, number, number],
};

/** Workspace geometry in whole CSS pixels, measured from the window edge each sidebar belongs to. */
export interface WorkspaceEdges {
  /** Width the leading sidebar reserves in layout; the work area starts here, or at the gutter. */
  leading: number;
  /** Where the leading sidebar's own trailing edge is: pinned and previewing both show it in full. */
  sidebar: number;
  /** Width the trailing sidebar reserves in layout. */
  trailing: number;
}
