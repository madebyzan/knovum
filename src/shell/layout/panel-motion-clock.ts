import { PANEL_MOTION } from "./use-workspace-edges";

export interface PanelMotionSnapshot {
  leading: number;
  sidebar: number;
  trailing: number;
  curve: number;
  rightToggle: number;
  controlsWidth: number;
}

/** Evaluates a cubic-bezier(x1, y1, x2, y2) timing curve at normalized time `x` in [0, 1]. */
export function evaluateCubicBezier(x: number, x1: number, y1: number, x2: number, y2: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const sampleDx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  let t = x;
  for (let i = 0; i < 5; i += 1) {
    const err = sampleX(t) - x;
    if (Math.abs(err) < 1e-5) return sampleY(t);
    const dx = sampleDx(t);
    if (Math.abs(dx) < 1e-6) break;
    t -= err / dx;
  }

  let lo = 0;
  let hi = 1;
  t = x;
  while (hi - lo > 1e-5) {
    const cur = sampleX(t);
    if (Math.abs(cur - x) < 1e-5) break;
    if (cur < x) lo = t;
    else hi = t;
    t = (lo + hi) * 0.5;
  }
  return sampleY(t);
}

function lerp(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

function snapshotsEqual(a: PanelMotionSnapshot, b: PanelMotionSnapshot): boolean {
  return (
    Math.abs(a.leading - b.leading) < 0.5 &&
    Math.abs(a.sidebar - b.sidebar) < 0.5 &&
    Math.abs(a.trailing - b.trailing) < 0.5 &&
    Math.abs(a.curve - b.curve) < 0.01 &&
    Math.abs(a.rightToggle - b.rightToggle) < 0.01 &&
    Math.abs(a.controlsWidth - b.controlsWidth) < 0.5
  );
}

interface PanelMotionClockOptions {
  onFrame(snapshot: PanelMotionSnapshot): void;
  onComplete(snapshot: PanelMotionSnapshot): void;
}

/**
 * Single-clock imperative rAF interpolator for the 3-column workspace shell.
 * Drives sidebars, `<main>`, topbar controls, and curved seam on the exact same frame in whole
 * CSS pixels — zero per-frame Vue re-renders and zero GPU-vs-MainThread tearing.
 */
export function createPanelMotionClock(options: PanelMotionClockOptions) {
  let frameId: number | undefined;
  let warmFrameId: number | undefined;
  let startTime = 0;
  let from: PanelMotionSnapshot | undefined;
  let target: PanelMotionSnapshot | undefined;
  let current: PanelMotionSnapshot | undefined;
  let running = false;

  const [x1, y1, x2, y2] = PANEL_MOTION.easing;

  function cancelFrames() {
    if (warmFrameId !== undefined) {
      cancelAnimationFrame(warmFrameId);
      warmFrameId = undefined;
    }
    if (frameId !== undefined) {
      cancelAnimationFrame(frameId);
      frameId = undefined;
    }
  }

  function step(now: number) {
    if (!from || !target) {
      running = false;
      frameId = undefined;
      return;
    }
    const raw = Math.min(1, Math.max(0, (now - startTime) / PANEL_MOTION.durationMs));
    const eased = evaluateCubicBezier(raw, x1, y1, x2, y2);
    const next: PanelMotionSnapshot = {
      leading: Math.round(lerp(from.leading, target.leading, eased)),
      sidebar: Math.round(lerp(from.sidebar, target.sidebar, eased)),
      trailing: Math.round(lerp(from.trailing, target.trailing, eased)),
      curve: raw >= 1 ? target.curve : lerp(from.curve, target.curve, eased),
      rightToggle: raw >= 1 ? target.rightToggle : lerp(from.rightToggle, target.rightToggle, eased),
      controlsWidth: Math.round(lerp(from.controlsWidth, target.controlsWidth, eased)),
    };
    current = next;
    options.onFrame(next);
    if (raw < 1) {
      frameId = requestAnimationFrame(step);
      return;
    }
    running = false;
    frameId = undefined;
    const settled = { ...target };
    current = settled;
    options.onComplete(settled);
  }

  return {
    isRunning: () => running,
    current: () => current,
    sync(snapshot: PanelMotionSnapshot) {
      cancelFrames();
      running = false;
      from = { ...snapshot };
      target = { ...snapshot };
      current = { ...snapshot };
    },
    animateTo(nextTarget: PanelMotionSnapshot, startFrom?: PanelMotionSnapshot, deferOneFrame = false) {
      const origin = startFrom ?? current ?? nextTarget;
      if (snapshotsEqual(origin, nextTarget)) {
        this.sync(nextTarget);
        return false;
      }
      cancelFrames();
      from = { ...origin };
      target = { ...nextTarget };
      current = { ...origin };
      running = true;
      options.onFrame(origin);

      const begin = () => {
        warmFrameId = undefined;
        startTime = performance.now();
        frameId = requestAnimationFrame(step);
      };

      if (deferOneFrame) {
        // Let a freshly-mounted sidebar subtree complete its first layout pass before frame 0 of the slide.
        warmFrameId = requestAnimationFrame(begin);
      } else {
        begin();
      }
      return true;
    },
    stop() {
      cancelFrames();
      running = false;
    },
  };
}
