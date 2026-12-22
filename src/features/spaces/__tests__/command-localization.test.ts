import { afterEach, expect, it, onTestFinished } from "vitest";
import { computed } from "vue";

import { ensureLocaleLoaded, i18n } from "../../../foundation/i18n/instance";
import {
  documentEditCommands,
  registerDocumentEditCommands,
} from "../document-editing/document-edit-commands";
import { imageActionHelp } from "../image-editing/presentation/canvas/image-action-help";

const originalLocale = i18n.global.locale.value;
afterEach(() => {
  i18n.global.locale.value = originalLocale;
});

it("updates consumer messages after a language switch without a supplied translator", async () => {
  onTestFinished(
    registerDocumentEditCommands({
      canUndo: () => true,
      canRedo: () => false,
      undo: () => {},
      redo: () => {},
      find: () => {},
      focusOutline: () => {},
      hasOutline: () => false,
      save: async () => {},
    }),
  );

  i18n.global.locale.value = "en";
  const undo = computed(() => documentEditCommands().find(({ id }) => id === "document.undo")?.title);
  const help = computed(() => imageActionHelp({ state: "checking" })?.label);
  expect(undo.value).toBe("Undo");
  expect(help.value).toBe("Checking image capabilities…");

  await ensureLocaleLoaded("zh-CN");
  i18n.global.locale.value = "zh-CN";
  expect(undo.value).toBe("撤销");
  expect(help.value).toBe("正在检查图像处理能力…");
});
