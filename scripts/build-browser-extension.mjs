import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "vite";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const extRoot = path.join(repoRoot, "browser-extension");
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
  await buildExtensionBundle(path.join(extRoot, "src", "popup", "popup.ts"), distDir, "popup.js");
  await buildNodeCdpRunner(
    path.join(extRoot, "src", "publishing", "cdp-cli.ts"),
    tauriRunnerDir,
    "publish-cdp-runner.mjs",
  );

  fs.copyFileSync(path.join(extRoot, "manifest.json"), path.join(distDir, "manifest.json"));
  fs.copyFileSync(path.join(extRoot, "src", "popup", "popup.html"), path.join(distDir, "popup.html"));
  fs.cpSync(path.join(extRoot, "icons"), path.join(distDir, "icons"), { recursive: true });
  console.log("Built Knovum browser extension and Managed Chrome CDP runner.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildBrowserExtension().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
