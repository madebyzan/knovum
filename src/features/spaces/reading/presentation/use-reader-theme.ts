import { useDocumentTheme } from "../../../../shared/dom/use-document-theme";

/** Tracks Knovum's active light/dark document theme for syntax-highlighted reading surfaces. */
export function useReaderTheme() {
  const { isDark } = useDocumentTheme();
  return { isDark };
}
