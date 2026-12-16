import type { ComputedRef, InjectionKey } from "vue";

/**
 * True while the shell is actively animating a sidebar open/close slide. Heavy stage surfaces
 * (Konva viewport culling, DOM overlay admission) defer host-width resyncs until the slide settles
 * so 50-1000+ node canvases never stutter mid-animation.
 */
export const workspaceLayoutMotionKey: InjectionKey<ComputedRef<boolean>> = Symbol(
  "workspace-layout-motion",
);
