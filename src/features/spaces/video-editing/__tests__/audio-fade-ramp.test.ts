import { describe, expect, it } from "vitest";

import { rampGain } from "../timing";

/** The preview mixer's own ramp, kept here to pin the shared owner to the level it produced. */
function previousLevel(lengthMs: number, fadeInMs: number, fadeOutMs: number, offsetMs: number) {
  const remaining = lengthMs - offsetMs;
  const rise = fadeInMs > 0 ? Math.min(1, offsetMs / fadeInMs) : 1;
  const fall = fadeOutMs > 0 ? Math.min(1, remaining / fadeOutMs) : 1;
  return Math.max(0, Math.min(rise, fall));
}

describe("audio fade ramp", () => {
  it("keeps the level the preview mixer computed, across every fade shape", () => {
    const lengths = [0, 1_000, 4_000];
    const fades = [0, 1, 500, 4_000, 9_000];
    const offsets = [-1_000, -1, 0, 1, 500, 2_000, 3_999, 4_000, 5_000, 40_000];
    for (const lengthMs of lengths) {
      for (const fadeInMs of fades) {
        for (const fadeOutMs of fades) {
          for (const offsetMs of offsets) {
            expect(rampGain(lengthMs, fadeInMs, fadeOutMs, offsetMs)).toBe(
              previousLevel(lengthMs, fadeInMs, fadeOutMs, offsetMs),
            );
          }
        }
      }
    }
  });

  it("scales the ramp by volume the way the mixer envelope did", () => {
    const voice = { lengthMs: 4_000, fadeInMs: 1_000, fadeOutMs: 2_000, volume: 0.6 };
    for (const offsetMs of [-10, 0, 250, 1_000, 2_500, 3_900, 4_000, 8_000]) {
      const remaining = voice.lengthMs - offsetMs;
      const rise = voice.fadeInMs > 0 ? Math.min(1, offsetMs / voice.fadeInMs) : 1;
      const fall = voice.fadeOutMs > 0 ? Math.min(1, remaining / voice.fadeOutMs) : 1;
      expect(voice.volume * rampGain(voice.lengthMs, voice.fadeInMs, voice.fadeOutMs, offsetMs)).toBe(
        voice.volume * Math.max(0, Math.min(rise, fall)),
      );
    }
  });
});
