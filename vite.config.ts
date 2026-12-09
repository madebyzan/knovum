import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

const host = process.env.TAURI_DEV_HOST;

// Order matters: "@tiptap/pm" must be matched before the catch-all "@tiptap" entry.
const VENDOR_CHUNKS = [
  ["/node_modules/pdfjs-dist/", "vendor-pdfjs"],
  ["/node_modules/shiki/", "vendor-shiki"],
  ["/node_modules/@shikijs/", "vendor-shiki"],
  ["/node_modules/@tiptap/pm/", "vendor-prosemirror"],
  ["/node_modules/prosemirror-", "vendor-prosemirror"],
  ["/node_modules/@tiptap/", "vendor-tiptap"],
  ["/node_modules/katex/", "vendor-katex"],
  ["/node_modules/konva/", "vendor-konva"],
  ["/node_modules/vue-konva/", "vendor-konva"],
  ["/node_modules/mediabunny/", "vendor-mediabunny"],
] as const;

const LOCALE_CHUNK_RE = /\/src\/locales\/([^/]+)\//;

function resolveChunkName(id: string): string | undefined {
  const localeMatch = LOCALE_CHUNK_RE.exec(id);
  if (localeMatch) return `locale-${localeMatch[1]}`;
  // Shiki grammars and themes are per-language lazy chunks; grouping them would defeat loadLanguage().
  if (id.includes("/node_modules/@shikijs/langs/") || id.includes("/node_modules/@shikijs/themes/")) {
    return undefined;
  }
  return VENDOR_CHUNKS.find(([prefix]) => id.includes(prefix))?.[1];
}

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    // pdf.js fetches its worker, decoders and font data by name at run time.
    viteStaticCopy({
      targets: [
        {
          src: "node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs",
          dest: "pdfjs",
          rename: { stripBase: true },
        },
        ...["cmaps", "standard_fonts", "wasm", "iccs"].map((directory) => ({
          src: `node_modules/pdfjs-dist/${directory}/*`,
          dest: `pdfjs/${directory}`,
          rename: { stripBase: true as const },
        })),
      ],
    }),
  ],
  // Module workers must keep dynamic imports lazy; the IIFE default inlines every Shiki grammar.
  worker: { format: "es" },
  build: {
    // Platform floor is macOS 14 (Safari 17 WKWebView) and Windows 10 2004+ (evergreen WebView2).
    target: "safari17",
    modulePreload: { polyfill: false },
    reportCompressedSize: false,
    rolldownOptions: {
      output: {
        // Keep shared framework runtime helpers (Vue, Vite preload helper) out of lazy feature vendor chunks.
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              debugName: "knovum-chunks",
              name: (id) => resolveChunkName(id),
            },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    // Everything the app can reach, including lazy chunks: a dependency discovered after startup makes
    // Vite re-optimize and invalidate in-flight dynamic imports ("Importing a module script failed").
    include: [
      "@internationalized/date",
      "@lucide/vue",
      "@mermaid-js/layout-elk",
      "@mozilla/readability",
      "@tanstack/vue-query",
      "@tanstack/vue-virtual",
      "@tiptap/core",
      "@tiptap/extension-code-block",
      "@tiptap/extension-file-handler",
      "@tiptap/extension-find-and-replace",
      "@tiptap/extension-highlight",
      "@tiptap/extension-image",
      "@tiptap/extension-list",
      "@tiptap/extension-mathematics",
      "@tiptap/extension-subscript",
      "@tiptap/extension-superscript",
      "@tiptap/extension-table",
      "@tiptap/extension-text-align",
      "@tiptap/extension-text-style",
      "@tiptap/extension-typography",
      "@tiptap/extensions",
      "@tiptap/markdown",
      "@tiptap/pm/model",
      "@tiptap/pm/state",
      "@tiptap/pm/view",
      "@tiptap/starter-kit",
      "@tiptap/suggestion",
      "@tiptap/vue-3",
      "@tiptap/vue-3/menus",
      "@vueuse/core",
      "clsx",
      "dompurify",
      "es-toolkit",
      "es-toolkit/predicate",
      "katex",
      "konva",
      "konva/lib/Global",
      "konva/lib/Group",
      "konva/lib/Layer",
      "konva/lib/Stage",
      "konva/lib/Tween",
      "konva/lib/shapes/Arrow",
      "konva/lib/shapes/Circle",
      "konva/lib/shapes/Label",
      "konva/lib/shapes/Line",
      "konva/lib/shapes/Rect",
      "konva/lib/shapes/Text",
      "konva/lib/shapes/Transformer",
      "markdown-it",
      "p-limit",
      "pathe",
      "pinia",
      "rbush",
      "reka-ui",
      "tailwind-merge",
      "tinykeys",
      "ufo",
      "vue",
      "vue-i18n",
      "vue-konva/core",
      "vue-router",
      "vue-sonner",
      "@tauri-apps/api/app",
      "@tauri-apps/api/core",
      "@tauri-apps/api/dpi",
      "@tauri-apps/api/event",
      "@tauri-apps/api/menu",
      "@tauri-apps/api/webview",
      "@tauri-apps/api/window",
      "@tauri-apps/plugin-dialog",
      "@tauri-apps/plugin-fs",
      "@tauri-apps/plugin-log",
      "@tauri-apps/plugin-opener",
      "@tauri-apps/plugin-os",
      "@tauri-apps/plugin-store",
      "docx-preview",
      "fast-fuzzy",
      "mediabunny",
      "mermaid",
      "pdfjs-dist/legacy/build/pdf.mjs",
      "pdfjs-dist/legacy/web/pdf_viewer.mjs",
      "shiki/core",
      "shiki/langs",
      "shiki/themes/github-light-default.mjs",
      "shiki/themes/github-dark-default.mjs",
      "shiki/engine/javascript",
      "tauri-plugin-clipboard-api",
      "zod",
    ],
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    warmup: {
      clientFiles: ["./index.html", "./src/features/spaces/SpaceView.vue"],
    },
    ...(host
      ? {
          hmr: {
            protocol: "ws" as const,
            host,
            port: 1421,
          },
        }
      : {}),
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
