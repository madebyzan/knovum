import { createSharedComposable, useMutationObserver } from "@vueuse/core";
import { computed, readonly, shallowRef } from "vue";

function readDocumentTheme(): string {
  if (typeof document === "undefined") return "light";
  return document.documentElement.getAttribute("data-theme") ?? "light";
}

/**
 * Tracks the active `data-theme` attribute on `document.documentElement` through a single shared
 * `MutationObserver`, preventing per-card observer fanout across mounted canvas nodes and readers.
 */
export const useDocumentTheme = createSharedComposable(() => {
  const theme = shallowRef(readDocumentTheme());
  if (typeof document !== "undefined") {
    useMutationObserver(
      () => document.documentElement,
      () => {
        const next = readDocumentTheme();
        if (theme.value !== next) theme.value = next;
      },
      { attributes: true, attributeFilter: ["data-theme"] },
    );
  }
  const isDark = computed(() => theme.value === "dark");
  return {
    theme: readonly(theme),
    isDark,
  };
});
