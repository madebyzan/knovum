/**
 * Central memory budget policy for Knovum's multi-Space workbench (Tauri 2 / WKWebView).
 *
 * - Tier 1 (pure in-memory state snapshots): cheap JS objects; keep a generous LRU window.
 * - Tier 2 (heavy interactive surfaces): bounded LRU `<KeepAlive>` / mounted pools to deliver
 *   instant back-and-forth Space switching without exhausting WKWebView GPU/DOM memory.
 * - Tier 3 (infinite canvas): strictly single Konva Stage with frame-budgeted DOM admission.
 */
export const WORKSPACE_MEMORY_POLICY = {
  /** Max per-Space conversation snapshots retained in memory (Tier 1). */
  maxConversationSpaces: 24,
  /** Max mounted reading surfaces kept alive in the LRU pool (Tier 2). */
  maxKeptAliveReaderSurfaces: 3,
  /** Max mounted document/video editor tabs kept alive in the LRU pool (Tier 2). */
  maxKeptAliveEditorTabs: 6,
  /** Max pages kept hydrated on either side of the current PDF page before offscreen cleanup. */
  pdfOffscreenPageRadius: 4,
} as const;
