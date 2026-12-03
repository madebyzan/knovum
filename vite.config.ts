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

function vendorChunk(id: string): string | undefined {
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
    rollupOptions: {
      output: {
        manualChunks(id) {
          const localeMatch = /\/src\/foundation\/i18n\/locales\/([^/]+)\//.exec(id);
          if (localeMatch) return `locale-${localeMatch[1]}`;
          return vendorChunk(id);
        },
      },
    },
  },
  optimizeDeps: {
    include: [
      "@internationalized/date",
      "@mermaid-js/layout-elk",
      "@tiptap/vue-3",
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
      "shiki",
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
