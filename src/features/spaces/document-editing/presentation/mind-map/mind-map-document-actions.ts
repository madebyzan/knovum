import { toSVGString, type ColorScheme, type RenderResult } from "@markmap/render";

import { safeExportFileName } from "../../../assets/export/naming";
import { saveSpaceTextFile } from "../../../assets/export/text";

export function exportMarkmapToSvgFile(
  title: string,
  result: RenderResult,
  colorScheme: ColorScheme,
): Promise<boolean> {
  return saveSpaceTextFile({
    defaultPath: `${safeExportFileName(title) || "mind-map"}.svg`,
    filters: [{ name: "SVG", extensions: ["svg"] }],
    text: toSVGString(result, { padding: 36, background: true, colorScheme }),
  });
}
