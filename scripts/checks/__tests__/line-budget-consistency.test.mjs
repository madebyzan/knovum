import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

import { DEFAULT_LINE_LIMITS } from "../../../.agents/skills/architecture-guardrails/scripts/lib/line-budget.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");
const DRIFT_HINT =
  "line budget drifted; sync .oxlintrc.json, src-tauri/src/architecture_tests.rs, python/tests/test_architecture.py, and .agents/skills/architecture-guardrails/scripts/lib/line-budget.mjs";

function readRepoFile(relativePath) {
  return fs.readFileSync(path.join(REPO_ROOT, relativePath), "utf8");
}

function extractLimit(source, pattern, label) {
  const match = pattern.exec(source);
  assert.ok(match, `unable to locate the ${label} line budget`);
  return Number(match[1]);
}

test("web line budget: oxlint max-lines matches the shared script defaults", () => {
  const oxlintConfig = JSON.parse(readRepoFile(".oxlintrc.json"));
  const [, maxLinesOptions] = oxlintConfig.rules["max-lines"];
  for (const extension of [".ts", ".tsx", ".js", ".mjs"]) {
    assert.equal(maxLinesOptions.max, DEFAULT_LINE_LIMITS[extension], DRIFT_HINT);
  }
});

test("rust line budget: architecture_tests.rs matches the shared script defaults", () => {
  const rustTests = readRepoFile("src-tauri/src/architecture_tests.rs");
  assert.equal(
    extractLimit(rustTests, /if non_blank > (\d+)/u, "rust file"),
    DEFAULT_LINE_LIMITS[".rs"],
    DRIFT_HINT,
  );
  assert.equal(extractLimit(rustTests, /if len > (\d+)/u, "tauri command"), 40, DRIFT_HINT);
});

test("python line budget: test_architecture.py matches the shared script defaults", () => {
  const pythonTests = readRepoFile("python/tests/test_architecture.py");
  assert.equal(
    extractLimit(pythonTests, /if non_blank > (\d+):/u, "python file"),
    DEFAULT_LINE_LIMITS[".py"],
    DRIFT_HINT,
  );
});
