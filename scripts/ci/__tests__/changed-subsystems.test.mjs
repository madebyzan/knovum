import assert from "node:assert/strict";
import test from "node:test";

import { KNOVUM_DOCS_CONFIG } from "../../checks/docs-integrity.mjs";
import { generatedContractOutputs } from "../../contracts.mjs";
import { classifyChangedFiles } from "../changed-subsystems.mjs";

test("every docs-integrity entry triggers the web quality gate", () => {
  for (const entry of KNOVUM_DOCS_CONFIG.docs) {
    const sample = entry.endsWith(".md") ? entry : `${entry}/sample.md`;
    const classified = classifyChangedFiles([sample]);
    assert.equal(classified.web, true, `expected ${sample} to trigger web checks`);
    assert.equal(classified.rust, false, `did not expect ${sample} to trigger rust checks`);
  }
});

test("every generated contract output triggers rust contract verification", () => {
  for (const output of generatedContractOutputs) {
    const sample = output.includes(".") ? output : `${output}/sample.ts`;
    const classified = classifyChangedFiles([sample]);
    assert.equal(classified.rust, true, `expected ${sample} to trigger rust checks`);
  }
});

test("isolated subsystem edits only activate their owning gates", () => {
  assert.deepEqual(classifyChangedFiles(["src/app/App.vue"]), {
    python: false,
    web: true,
    rust: false,
    inference: false,
  });
  assert.deepEqual(classifyChangedFiles(["python/src/knovum_agent_runtime/main.py"]), {
    python: true,
    web: false,
    rust: false,
    inference: false,
  });
  assert.deepEqual(classifyChangedFiles(["src-tauri/src/main.rs"]), {
    python: false,
    web: false,
    rust: true,
    inference: false,
  });
  assert.deepEqual(classifyChangedFiles(["src-tauri/Cargo.toml", "src-tauri/Cargo.lock"]), {
    python: false,
    web: false,
    rust: true,
    inference: false,
  });
  assert.deepEqual(classifyChangedFiles(["src-tauri/crates/inference-worker/src/main.rs"]), {
    python: false,
    web: false,
    rust: true,
    inference: true,
  });
  assert.deepEqual(classifyChangedFiles(["website/index.html"]), {
    python: false,
    web: false,
    rust: false,
    inference: false,
  });
});

test("shared composite action and workflow edits fan out to every consumer", () => {
  assert.deepEqual(classifyChangedFiles([".github/actions/setup-node-pnpm/action.yml"]), {
    python: true,
    web: true,
    rust: true,
    inference: false,
  });
  assert.deepEqual(classifyChangedFiles([".github/actions/setup-uv/action.yml"]), {
    python: true,
    web: false,
    rust: true,
    inference: false,
  });
  assert.deepEqual(classifyChangedFiles([".github/actions/run-cargo-deny/action.yml"]), {
    python: false,
    web: false,
    rust: true,
    inference: false,
  });
});

test("shared env defaults and quick-capture/vitest entrypoints activate their owning gates", () => {
  assert.deepEqual(classifyChangedFiles([".env.example"]), {
    python: false,
    web: true,
    rust: true,
    inference: false,
  });
  assert.deepEqual(classifyChangedFiles(["quick-capture.html"]), {
    python: false,
    web: true,
    rust: false,
    inference: false,
  });
  assert.deepEqual(classifyChangedFiles(["vitest.setup.ts"]), {
    python: false,
    web: true,
    rust: false,
    inference: false,
  });
});
