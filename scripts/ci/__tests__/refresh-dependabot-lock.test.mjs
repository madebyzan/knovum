import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

import { resolvePinnedCratesForBranch } from "../refresh-dependabot-lock.mjs";

const WORKER_MANIFEST = readFileSync(
  resolve(import.meta.dirname, "../../../src-tauri/crates/inference-worker/Cargo.toml"),
  "utf8",
);

test("derives exact-pinned inference-worker crates from Cargo.toml for each Dependabot group", () => {
  assert.deepEqual(
    resolvePinnedCratesForBranch("dependabot/cargo/src-tauri/candle-abc123", WORKER_MANIFEST),
    ["candle-core", "candle-nn", "candle-transformers"],
  );
  assert.deepEqual(
    resolvePinnedCratesForBranch("dependabot/cargo/src-tauri/tokenizers-abc123", WORKER_MANIFEST),
    ["tokenizers"],
  );
  assert.deepEqual(
    resolvePinnedCratesForBranch("dependabot/cargo/src-tauri/libloading-abc123", WORKER_MANIFEST),
    ["libloading"],
  );
  assert.throws(
    () => resolvePinnedCratesForBranch("dependabot/cargo/src-tauri/serde-1.0", WORKER_MANIFEST),
    /Unexpected Dependabot branch/u,
  );
});
