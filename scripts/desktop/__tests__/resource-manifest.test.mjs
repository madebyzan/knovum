import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { sealResourceManifest, verifyResourceManifest } from "../packaging/resource-manifest.mjs";

test("a final resource cannot authorize its own corrupted bytes", () => {
  const root = mkdtempSync(join(tmpdir(), "knovum-bundle-"));
  try {
    mkdirSync(join(root, "bin"));
    writeFileSync(join(root, "bin/worker"), "original");
    const trusted = sealResourceManifest(root, "manifest.json", { target: "macos-x64" });
    verifyResourceManifest(root, "manifest.json", trusted);
    writeFileSync(join(root, "bin/worker"), "modified");
    assert.throws(() => verifyResourceManifest(root, "manifest.json", trusted), /bytes differ/);
    sealResourceManifest(root, "manifest.json", { target: "macos-x64" });
    assert.throws(() => verifyResourceManifest(root, "manifest.json", trusted), /manifest differs/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
