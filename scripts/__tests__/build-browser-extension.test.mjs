import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  deriveChromeExtensionId,
  stripManifestKeyTransform,
  toChromeManifestVersion,
} from "../build-browser-extension.mjs";
import { writeZipArchive } from "../release/zip-archive.mjs";

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

test("browser-extension manifest key derives the exact OFFICIAL_EXTENSION_ID compiled into Rust", () => {
  const manifest = JSON.parse(readFileSync(join(repoRoot, "browser-extension/manifest.json"), "utf8"));
  assert.ok(typeof manifest.key === "string" && manifest.key.length > 0, "manifest.json must pin key");
  const derivedId = deriveChromeExtensionId(manifest.key);
  assert.match(derivedId, /^[a-p]{32}$/u);

  const rustSource = readFileSync(
    join(repoRoot, "src-tauri/src/local_gateway/companion_extension.rs"),
    "utf8",
  );
  const match = /OFFICIAL_EXTENSION_ID:\s*&str\s*=\s*"([a-p]{32})"/u.exec(rustSource);
  assert.ok(match, "Rust companion_extension.rs must declare OFFICIAL_EXTENSION_ID");
  assert.equal(derivedId, match[1]);
});

test("toChromeManifestVersion converts stable and prerelease semver into valid Chrome versions", () => {
  assert.deepEqual(toChromeManifestVersion("0.6.2"), {
    version: "0.6.2",
    versionName: "0.6.2",
  });
  assert.deepEqual(toChromeManifestVersion("1.0.0-beta.5"), {
    version: "1.0.0.5",
    versionName: "1.0.0-beta.5",
  });
  assert.throws(() => toChromeManifestVersion("invalid"));
});

test("writeZipArchive builds deterministic standard ZIPs and optionally strips manifest key for CWS", () => {
  const dir = mkdtempSync(join(tmpdir(), "knovum-ext-zip-"));
  const src = join(dir, "dist");
  const zipPath = join(dir, "ext.zip");
  const cwsZipPath = join(dir, "ext-cws.zip");
  try {
    mkdirSync(join(src, "icons"), { recursive: true });
    writeFileSync(
      join(src, "manifest.json"),
      JSON.stringify({ manifest_version: 3, name: "Knovum", version: "1.0.0", key: "PUBLIC_KEY_SAMPLE" }),
    );
    writeFileSync(join(src, "icons/icon-16.png"), Buffer.from([137, 80, 78, 71, 1, 2, 3, 4]));

    writeZipArchive(src, zipPath);
    writeZipArchive(src, cwsZipPath, { transformEntry: stripManifestKeyTransform });

    const standardBytes = readFileSync(zipPath);
    const cwsBytes = readFileSync(cwsZipPath);
    assert.equal(standardBytes.readUInt32LE(0), 0x04034b50);
    assert.equal(cwsBytes.readUInt32LE(0), 0x04034b50);
    assert.ok(standardBytes.includes(Buffer.from("manifest.json")));
    assert.ok(standardBytes.includes(Buffer.from("icons/icon-16.png")));
    assert.ok(cwsBytes.length < standardBytes.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
