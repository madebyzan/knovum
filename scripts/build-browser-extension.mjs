import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { build } from "vite";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const extRoot = path.join(repoRoot, "browser-extension");
const popupRoot = path.join(extRoot, "src", "popup");
const distDir = path.join(extRoot, "dist");
const tauriRunnerDir = path.join(repoRoot, "src-tauri", "resources");

async function buildExtensionBundle(entry, outDir, fileName) {
  await build({
    configFile: false,
    publicDir: false,
    logLevel: "silent",
    build: {
      emptyOutDir: false,
      outDir,
      minify: false,
      sourcemap: false,
      lib: {
        entry,
        formats: ["es"],
        fileName: () => fileName,
      },
    },
  });
}

async function buildPageExtractorBundle(entry, outDir, fileName) {
  await build({
    configFile: false,
    publicDir: false,
    logLevel: "silent",
    build: {
      emptyOutDir: false,
      outDir,
      minify: true,
      sourcemap: false,
      lib: {
        entry,
        name: "__knovumExtract",
        formats: ["iife"],
        fileName: () => fileName,
      },
      rollupOptions: {
        output: {
          footer: "__knovumExtract.extractCurrentPage();",
        },
      },
    },
  });
}

async function buildPopupApp() {
  await build({
    configFile: false,
    root: popupRoot,
    base: "./",
    publicDir: false,
    logLevel: "silent",
    plugins: [vue(), tailwindcss()],
    build: {
      emptyOutDir: false,
      outDir: distDir,
      minify: true,
      sourcemap: false,
      cssCodeSplit: false,
      rollupOptions: {
        input: path.join(popupRoot, "popup.html"),
        output: {
          entryFileNames: "popup.js",
          chunkFileNames: "popup-[name].js",
          assetFileNames: (asset) =>
            asset.names?.[0]?.endsWith(".css") ? "popup.css" : "assets/[name][extname]",
        },
      },
    },
  });
}

async function buildNodeCdpRunner(entry, outDir, fileName) {
  await build({
    configFile: false,
    publicDir: false,
    logLevel: "silent",
    build: {
      emptyOutDir: false,
      outDir,
      minify: false,
      sourcemap: false,
      ssr: entry,
      rollupOptions: {
        external: [/^node:/],
        output: {
          format: "es",
          entryFileNames: fileName,
        },
      },
    },
  });
}

export async function buildBrowserExtension() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });
  fs.mkdirSync(tauriRunnerDir, { recursive: true });

  await buildExtensionBundle(path.join(extRoot, "src", "background.ts"), distDir, "background.js");
  await buildPageExtractorBundle(
    path.join(extRoot, "src", "capture", "extract-page-script.ts"),
    distDir,
    "extract-page.js",
  );
  await buildPopupApp();
  await buildNodeCdpRunner(
    path.join(extRoot, "src", "publishing", "cdp-cli.ts"),
    tauriRunnerDir,
    "publish-cdp-runner.mjs",
  );

  fs.copyFileSync(path.join(extRoot, "manifest.json"), path.join(distDir, "manifest.json"));
  fs.cpSync(path.join(extRoot, "icons"), path.join(distDir, "icons"), { recursive: true });
  console.log("Built Knovum browser extension and Managed Chrome CDP runner.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildBrowserExtension().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
