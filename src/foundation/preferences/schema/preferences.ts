import { z } from "zod";

import {
  canvasBackgroundPatterns,
  preferenceDensities,
  preferenceDefaults,
  preferenceLocales,
  preferencesSchemaVersion,
  preferenceTextSizes,
  preferenceThemes,
  workbenchWidthLimits,
} from "../../../shared/contracts/generated/core/contract-values";
import type { Preferences as PersistedPreferences } from "../../../shared/contracts/generated/core/Preferences";

function migrateLegacyNumericKey(
  workbench: Record<string, unknown>,
  legacyKey: string,
  targetKey: string,
): void {
  if (!(legacyKey in workbench)) return;
  if (workbench[targetKey] == null && typeof workbench[legacyKey] === "number") {
    workbench[targetKey] = workbench[legacyKey];
  }
  delete workbench[legacyKey];
}

function normalizeLegacyWorkbench(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const candidate = raw as Record<string, unknown>;
  if (!("sidebarWidth" in candidate) && !("rightSidebarWidth" in candidate)) return raw;
  const next = { ...candidate };
  migrateLegacyNumericKey(next, "sidebarWidth", "sidebarWidthPx");
  migrateLegacyNumericKey(next, "rightSidebarWidth", "rightSidebarWidthPx");
  return next;
}

const workbenchSchema = z.preprocess(
  normalizeLegacyWorkbench,
  z
    .object({
      sidebarVisible: z.boolean().default(preferenceDefaults.workbench.sidebarVisible),
      sidebarWidthPx: z
        .number()
        .int()
        .min(workbenchWidthLimits.sidebar[0])
        .max(workbenchWidthLimits.sidebar[1])
        .default(preferenceDefaults.workbench.sidebarWidthPx),
      rightSidebarVisible: z.boolean().default(preferenceDefaults.workbench.rightSidebarVisible),
      rightSidebarWidthPx: z
        .number()
        .int()
        .min(workbenchWidthLimits.rightSidebar[0])
        .max(workbenchWidthLimits.rightSidebar[1])
        .default(preferenceDefaults.workbench.rightSidebarWidthPx),
    })
    .strict(),
);

const preferencesSchema = z
  .object({
    theme: z.enum(preferenceThemes),
    density: z.enum(preferenceDensities),
    textSize: z.enum(preferenceTextSizes),
    locale: z.enum(preferenceLocales),
    backgroundTaskNotifications: z.boolean().default(preferenceDefaults.backgroundTaskNotifications),
    restorePreviousWorkspace: z.boolean().default(preferenceDefaults.restorePreviousWorkspace),
    workbench: workbenchSchema.prefault({}),
    canvas: z
      .object({
        backgroundPattern: z
          .enum(canvasBackgroundPatterns)
          .default(preferenceDefaults.canvas.backgroundPattern),
      })
      .strict()
      .prefault({}),
  })
  .strict() satisfies z.ZodType<PersistedPreferences>;

const persistedSchema = z
  .object({
    schemaVersion: z.literal(preferencesSchemaVersion),
    value: preferencesSchema,
  })
  .strict();

export type Preferences = z.infer<typeof preferencesSchema>;
export type ThemePreference = Preferences["theme"];
export type DensityPreference = Preferences["density"];
export type TextSizePreference = Preferences["textSize"];
export type LocalePreference = Preferences["locale"];
export type WorkbenchPreferences = Preferences["workbench"];
type CanvasPreferences = Preferences["canvas"];
export type CanvasBackgroundPattern = CanvasPreferences["backgroundPattern"];

export function decodePreferences(raw: unknown): Preferences {
  const current = persistedSchema.safeParse(raw);
  if (current.success) return current.data.value;
  throw new Error("Persisted preferences use an unsupported or invalid schema.");
}
