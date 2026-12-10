import assert from "node:assert/strict";
import { test } from "node:test";

import { isAtLeastVersion, sevenZipBannerVersion } from "../packaging/windows-installer-verify.mjs";

test("sevenZipBannerVersion parses standard 7-Zip version banners", () => {
  assert.equal(sevenZipBannerVersion("7-Zip 26.03 (x64) : Copyright (c) 1999-2026 Igor Pavlov"), "26.03");
  assert.equal(sevenZipBannerVersion("7-Zip (z) 24.09 (x64)"), "24.09");
  assert.equal(sevenZipBannerVersion("unrelated tool output"), undefined);
});

test("isAtLeastVersion compares dot-separated version floors accurately", () => {
  assert.equal(isAtLeastVersion("26.03", "26.03"), true);
  assert.equal(isAtLeastVersion("26.04", "26.03"), true);
  assert.equal(isAtLeastVersion("27.0", "26.03"), true);
  assert.equal(isAtLeastVersion("26.02", "26.03"), false);
  assert.equal(isAtLeastVersion("25.99", "26.03"), false);
});
