import { atLeastSectionMinimum } from "../../../model/structure/section-dimensions";

export interface SectionSize {
  width: number;
  height: number;
}

/**
 * Common output canvases, in pixels: a Section sized to one of them exports at that size. Ratio
 * presets are named by their ratio; `named` ones (paper, screen) carry a localized name.
 */
export const SECTION_SIZE_PRESETS = [
  { id: "1:1", width: 1080, height: 1080 },
  { id: "2:3", width: 1080, height: 1620 },
  { id: "9:16", width: 1080, height: 1920 },
  { id: "3:2", width: 1620, height: 1080 },
  { id: "16:9", width: 1920, height: 1080 },
  { id: "a4", width: 2480, height: 3508, named: true },
  { id: "web", width: 1366, height: 768, named: true },
] as const satisfies readonly (SectionSize & { id: string; named?: true })[];

export type SectionSizePreset = (typeof SECTION_SIZE_PRESETS)[number];

export function sectionSizePreset({ width, height }: SectionSize): SectionSizePreset | undefined {
  return SECTION_SIZE_PRESETS.find((preset) => preset.width === width && preset.height === height);
}

/**
 * The size an edit of one dimension asks for. With the ratio locked the other dimension follows
 * it, and both are held to the Section minimum without breaking the ratio.
 */
export function editedSectionSize(
  size: SectionSize,
  edit: Partial<SectionSize>,
  aspectMode: "locked" | "free",
): SectionSize {
  const lockRatio = aspectMode === "locked";
  const requested = { ...size, ...edit };
  const ratio = size.width / size.height;
  const proportional =
    edit.width === undefined
      ? { width: requested.height * ratio, height: requested.height }
      : { width: requested.width, height: requested.width / ratio };
  const { width, height } = atLeastSectionMinimum(lockRatio ? proportional : requested, {
    lockAspectRatio: lockRatio,
  });
  return { width: Math.round(width), height: Math.round(height) };
}
