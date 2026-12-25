import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "vite";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const extRoot = path.join(repoRoot, "browser-extensions", "knovum-publish");
const distDir = path.join(extRoot, "dist");
const tauriResourcePath = path.join(repoRoot, "src-tauri", "resources", "publish-adapter-runtime.js");

async function buildBundle(entry, outDir, fileName, format = "iife") {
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
        name: "KnovumPublishRuntime",
        formats: [format],
        fileName: () => fileName,
      },
    },
  });
}

export async function buildPublishExtension() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });
  fs.mkdirSync(path.dirname(tauriResourcePath), { recursive: true });

  await buildBundle(path.join(extRoot, "src", "adapters", "runner.ts"), distDir, "adapter-runner.js", "iife");
  await buildBundle(path.join(extRoot, "src", "background.ts"), distDir, "background.js", "es");
  await buildBundle(path.join(extRoot, "src", "popup.ts"), distDir, "popup.js", "es");

  fs.copyFileSync(path.join(extRoot, "manifest.json"), path.join(distDir, "manifest.json"));
  fs.copyFileSync(path.join(extRoot, "src", "popup.html"), path.join(distDir, "popup.html"));
  fs.copyFileSync(path.join(distDir, "adapter-runner.js"), tauriResourcePath);
  console.log("Built Knovum Publish Companion extension and Tauri adapter runtime.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildPublishExtension().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
