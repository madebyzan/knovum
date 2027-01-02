import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { build } from "vite";

import { writeZipArchive } from "./release/zip-archive.mjs";

const repoRoot = fileURLToPath(new URL("../", import.meta.url));
const extRoot = path.join(repoRoot, "browser-extension");
const popupRoot = path.join(extRoot, "src", "popup");
const distDir = path.join(extRoot, "dist");
const tauriResourcesDir = path.join(repoRoot, "src-tauri", "resources");
const tauriExtensionDir = path.join(tauriResourcesDir, "browser-extension");

const CHROME_VERSION_PART_MAX = 65_535;
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-[a-zA-Z0-9.-]*?(\d+))?(?:\+.*)?$/u;

export function deriveChromeExtensionId(base64PublicKey) {
  const der = Buffer.from(base64PublicKey.trim(), "base64");
  if (der.length === 0) throw new Error("Browser extension manifest key must be valid base64");
  const digest = createHash("sha256").update(der).digest("hex").slice(0, 32);
  return [...digest].map((hex) => String.fromCharCode(97 + Number.parseInt(hex, 16))).join("");
}

export function toChromeManifestVersion(semver) {
  const trimmed = String(semver ?? "").trim();
  const match = SEMVER_RE.exec(trimmed);
  if (!match) throw new Error(`Invalid package version for Chrome extension manifest: "${trimmed}"`);
  const parts = [match[1], match[2], match[3], ...(match[4] ? [match[4]] : [])].map((part) => {
    const value = Number.parseInt(part, 10);
    if (!Number.isInteger(value) || value < 0 || value > CHROME_VERSION_PART_MAX) {
      throw new Error(`Chrome manifest version component out of range (0-65535): "${part}"`);
    }
    return value;
  });
  return { version: parts.join("."), versionName: trimmed };
}

export function stripManifestKeyTransform(relPath, raw) {
  if (relPath !== "manifest.json") return raw;
  const manifest = JSON.parse(raw.toString("utf8"));
  delete manifest.key;
  return Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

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
      lib: { entry, formats: ["es"], fileName: () => fileName },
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
      lib: { entry, name: "__knovumExtract", formats: ["iife"], fileName: () => fileName },
      rollupOptions: { output: { footer: "__knovumExtract.extractCurrentPage();" } },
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
      rollupOptions: { external: [/^node:/], output: { format: "es", entryFileNames: fileName } },
    },
  });
}

function buildStampedManifest() {
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(extRoot, "manifest.json"), "utf8"));
  const { version, versionName } = toChromeManifestVersion(pkg.version);
  manifest.version = version;
  manifest.version_name = versionName;
  return { manifest, versionName };
}

export async function buildBrowserExtension(options = {}) {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });
  fs.mkdirSync(tauriResourcesDir, { recursive: true });

  await buildExtensionBundle(path.join(extRoot, "src", "background.ts"), distDir, "background.js");
  await buildPageExtractorBundle(
    path.join(extRoot, "src", "capture", "extract-page-script.ts"),
    distDir,
    "extract-page.js",
  );
  await buildPopupApp();
  await buildNodeCdpRunner(
    path.join(extRoot, "src", "publishing", "cdp-cli.ts"),
    tauriResourcesDir,
    "publish-cdp-runner.mjs",
  );

  const { manifest, versionName } = buildStampedManifest();
  fs.writeFileSync(path.join(distDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  fs.cpSync(path.join(extRoot, "icons"), path.join(distDir, "icons"), { recursive: true });

  fs.rmSync(tauriExtensionDir, { recursive: true, force: true });
  fs.cpSync(distDir, tauriExtensionDir, { recursive: true });

  if (options.zipPath) {
    writeZipArchive(distDir, path.resolve(options.zipPath));
  }
  if (options.cwsZipPath) {
    writeZipArchive(distDir, path.resolve(options.cwsZipPath), {
      transformEntry: stripManifestKeyTransform,
    });
  }

  console.log(`Built Knovum browser extension v${versionName} and Managed Chrome CDP runner.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rawArgs = process.argv.slice(2);
  const { values } = parseArgs({
    args: rawArgs[0] === "--" ? rawArgs.slice(1) : rawArgs,
    options: { zip: { type: "string" }, "cws-zip": { type: "string" } },
    strict: true,
  });
  buildBrowserExtension({ zipPath: values.zip, cwsZipPath: values["cws-zip"] }).catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
