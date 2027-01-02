import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { stageReleaseAssets } from "../release-manifest.mjs";

function makeTempReleaseRepo(version = "1.2.3") {
  const root = mkdtempSync(join(tmpdir(), "knovum-release-manifest-"));
  mkdirSync(join(root, "src-tauri"), { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ version }));
  writeFileSync(join(root, "src-tauri/tauri.conf.json"), JSON.stringify({ version: "../package.json" }));
  return root;
}

test("stageReleaseAssets normalizes macOS archives, builds latest.json, and writes SHA256SUMS", () => {
  const root = makeTempReleaseRepo("1.2.3");
  const inputDir = join(root, "artifacts");
  const outputDir = join(root, "staged");
  try {
    mkdirSync(join(inputDir, "release-darwin-aarch64/dmg"), { recursive: true });
    mkdirSync(join(inputDir, "release-darwin-aarch64/macos"), { recursive: true });
    writeFileSync(join(inputDir, "release-darwin-aarch64/dmg/Knovum_1.2.3_aarch64.dmg"), "arm-dmg");
    writeFileSync(join(inputDir, "release-darwin-aarch64/macos/Knovum.app.tar.gz"), "arm-tar");
    writeFileSync(join(inputDir, "release-darwin-aarch64/macos/Knovum.app.tar.gz.sig"), "arm-sig\n");

    mkdirSync(join(inputDir, "release-darwin-x86_64/dmg"), { recursive: true });
    mkdirSync(join(inputDir, "release-darwin-x86_64/macos"), { recursive: true });
    writeFileSync(join(inputDir, "release-darwin-x86_64/dmg/Knovum_1.2.3_x64.dmg"), "x64-dmg");
    writeFileSync(join(inputDir, "release-darwin-x86_64/macos/Knovum.app.tar.gz"), "x64-tar");
    writeFileSync(join(inputDir, "release-darwin-x86_64/macos/Knovum.app.tar.gz.sig"), "x64-sig\n");

    mkdirSync(join(inputDir, "release-windows-x86_64/nsis"), { recursive: true });
    writeFileSync(join(inputDir, "release-windows-x86_64/nsis/Knovum_1.2.3_x64-setup.exe"), "win-exe");
    writeFileSync(join(inputDir, "release-windows-x86_64/nsis/Knovum_1.2.3_x64-setup.exe.sig"), "win-sig\n");

    const staged = stageReleaseAssets({
      root,
      inputDir,
      outputDir,
      repository: "madebyzan/knovum",
      tag: "v1.2.3",
      updaterNotes: "Summary line.\n\n## Bug Fixes\n\n- Fixed startup crash.\n",
      pubDate: "2026-12-08T00:00:00Z",
    });

    assert.equal(staged.version, "1.2.3");
    assert.equal(staged.manifest.notes, "Summary line.\n\n## Bug Fixes\n\n- Fixed startup crash.");
    assert.deepEqual(Object.keys(staged.manifest.platforms).toSorted(), [
      "darwin-aarch64",
      "darwin-x86_64",
      "windows-x86_64",
    ]);
    assert.equal(
      staged.manifest.platforms["darwin-aarch64"].url,
      "https://github.com/madebyzan/knovum/releases/download/v1.2.3/Knovum_1.2.3_aarch64.app.tar.gz",
    );
    assert.equal(
      staged.manifest.platforms["darwin-x86_64"].url,
      "https://github.com/madebyzan/knovum/releases/download/v1.2.3/Knovum_1.2.3_x64.app.tar.gz",
    );
    assert.equal(
      staged.manifest.platforms["windows-x86_64"].url,
      "https://github.com/madebyzan/knovum/releases/download/v1.2.3/Knovum_1.2.3_x64-setup.exe",
    );

    const checksums = readFileSync(join(outputDir, "SHA256SUMS.txt"), "utf8");
    assert.match(checksums, /Knovum_1\.2\.3_aarch64\.app\.tar\.gz/u);
    assert.match(checksums, /Knovum_1\.2\.3_x64\.app\.tar\.gz/u);
    assert.match(checksums, /Knovum_1\.2\.3_x64-setup\.exe/u);
    assert.match(checksums, /latest\.json/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("stageReleaseAssets supports custom R2 download base URL while keeping signatures intact", () => {
  const root = makeTempReleaseRepo("1.2.3");
  const inputDir = join(root, "artifacts");
  const outputDir = join(root, "staged");
  try {
    mkdirSync(join(inputDir, "release-darwin-aarch64/dmg"), { recursive: true });
    mkdirSync(join(inputDir, "release-darwin-aarch64/macos"), { recursive: true });
    writeFileSync(join(inputDir, "release-darwin-aarch64/dmg/Knovum_1.2.3_aarch64.dmg"), "arm-dmg");
    writeFileSync(join(inputDir, "release-darwin-aarch64/macos/Knovum.app.tar.gz"), "arm-tar");
    writeFileSync(join(inputDir, "release-darwin-aarch64/macos/Knovum.app.tar.gz.sig"), "arm-sig\n");

    mkdirSync(join(inputDir, "release-darwin-x86_64/dmg"), { recursive: true });
    mkdirSync(join(inputDir, "release-darwin-x86_64/macos"), { recursive: true });
    writeFileSync(join(inputDir, "release-darwin-x86_64/dmg/Knovum_1.2.3_x64.dmg"), "x64-dmg");
    writeFileSync(join(inputDir, "release-darwin-x86_64/macos/Knovum.app.tar.gz"), "x64-tar");
    writeFileSync(join(inputDir, "release-darwin-x86_64/macos/Knovum.app.tar.gz.sig"), "x64-sig\n");

    mkdirSync(join(inputDir, "release-windows-x86_64/nsis"), { recursive: true });
    writeFileSync(join(inputDir, "release-windows-x86_64/nsis/Knovum_1.2.3_x64-setup.exe"), "win-exe");
    writeFileSync(join(inputDir, "release-windows-x86_64/nsis/Knovum_1.2.3_x64-setup.exe.sig"), "win-sig\n");

    const staged = stageReleaseAssets({
      root,
      inputDir,
      outputDir,
      repository: "madebyzan/knovum",
      tag: "v1.2.3",
      updaterNotes: "R2 release",
      downloadBaseUrl: "https://releases.knovum.app/",
      pubDate: "2026-12-08T00:00:00Z",
    });

    assert.equal(
      staged.manifest.platforms["darwin-aarch64"].url,
      "https://releases.knovum.app/v1.2.3/Knovum_1.2.3_aarch64.app.tar.gz",
    );
    assert.equal(staged.manifest.platforms["darwin-aarch64"].signature, "arm-sig");
    assert.equal(
      staged.manifest.platforms["windows-x86_64"].url,
      "https://releases.knovum.app/v1.2.3/Knovum_1.2.3_x64-setup.exe",
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("stageReleaseAssets stages the Chrome companion extension zip into output and SHA256SUMS", () => {
  const root = makeTempReleaseRepo("1.2.3");
  const inputDir = join(root, "artifacts");
  const outputDir = join(root, "staged");
  try {
    mkdirSync(join(inputDir, "release-darwin-aarch64/dmg"), { recursive: true });
    mkdirSync(join(inputDir, "release-darwin-aarch64/macos"), { recursive: true });
    writeFileSync(join(inputDir, "release-darwin-aarch64/dmg/Knovum_1.2.3_aarch64.dmg"), "arm-dmg");
    writeFileSync(join(inputDir, "release-darwin-aarch64/macos/Knovum.app.tar.gz"), "arm-tar");
    writeFileSync(join(inputDir, "release-darwin-aarch64/macos/Knovum.app.tar.gz.sig"), "arm-sig\n");

    mkdirSync(join(inputDir, "release-darwin-x86_64/dmg"), { recursive: true });
    mkdirSync(join(inputDir, "release-darwin-x86_64/macos"), { recursive: true });
    writeFileSync(join(inputDir, "release-darwin-x86_64/dmg/Knovum_1.2.3_x64.dmg"), "x64-dmg");
    writeFileSync(join(inputDir, "release-darwin-x86_64/macos/Knovum.app.tar.gz"), "x64-tar");
    writeFileSync(join(inputDir, "release-darwin-x86_64/macos/Knovum.app.tar.gz.sig"), "x64-sig\n");

    mkdirSync(join(inputDir, "release-windows-x86_64/nsis"), { recursive: true });
    writeFileSync(join(inputDir, "release-windows-x86_64/nsis/Knovum_1.2.3_x64-setup.exe"), "win-exe");
    writeFileSync(join(inputDir, "release-windows-x86_64/nsis/Knovum_1.2.3_x64-setup.exe.sig"), "win-sig\n");

    mkdirSync(join(inputDir, "browser-extension"), { recursive: true });
    writeFileSync(join(inputDir, "browser-extension/Knovum_1.2.3_chrome-extension.zip"), "zip-bytes");

    const staged = stageReleaseAssets({
      root,
      inputDir,
      outputDir,
      repository: "madebyzan/knovum",
      tag: "v1.2.3",
      updaterNotes: "Includes Chrome companion extension.",
      pubDate: "2026-12-08T00:00:00Z",
    });

    assert.equal(staged.browserExtensionAsset, "Knovum_1.2.3_chrome-extension.zip");
    const checksums = readFileSync(join(outputDir, "SHA256SUMS.txt"), "utf8");
    assert.match(checksums, /Knovum_1\.2\.3_chrome-extension\.zip/u);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
