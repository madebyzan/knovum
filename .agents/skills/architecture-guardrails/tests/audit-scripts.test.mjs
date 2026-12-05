import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { runFileBudgetAudit } from "../scripts/audit-file-budget.mjs";
import { runFrontendStructureAudit } from "../scripts/audit-frontend-structure.mjs";
import { runModuleLayoutAudit } from "../scripts/audit-module-layout.mjs";

const structureScript = fileURLToPath(new URL("../scripts/audit-frontend-structure.mjs", import.meta.url));

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arch-guardrails-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("audit-frontend-structure passes on clean modular frontend layout", () => {
  const root = makeTempRepo({
    "src/features/billing/billing-store.ts": "export const ready = true;\n",
    "src/features/billing/presentation/InvoicePanel.vue":
      '<script setup lang="ts">\nconst ok = true;\n</script>\n<template><div>{{ ok }}</div></template>\n',
  });
  try {
    const result = runFrontendStructureAudit({ root, src: "src" });
    assert.equal(result.checkedFiles, 2);
    assert.deepEqual(result.findings, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("audit-frontend-structure catches catch-all dirs, barrels, Vue rules, and custom patterns", () => {
  const root = makeTempRepo({
    "src/utils/index.ts": "export const x = JSON.parse(JSON.stringify({}));\n",
    "src/features/billing/components/InvoiceCard.vue":
      "<script>\nexport default {};\n</script>\n<style scoped>.a { @apply flex; }</style>\n",
    "guardrails.json": JSON.stringify({
      frontendStructure: {
        customPatternRules: [
          { id: "no-eval", pattern: "\\beval\\(", message: "eval is forbidden" },
        ],
      },
    }),
  });
  try {
    const run = spawnSync(
      process.execPath,
      [structureScript, "--root", root, "--config", "guardrails.json", "--format", "json"],
      { encoding: "utf8" },
    );
    assert.equal(run.status, 1);
    const parsed = JSON.parse(run.stdout);
    const rules = new Set(parsed.findings.map((f) => f.rule));
    assert.ok(rules.has("no-catchall-dir"));
    assert.ok(rules.has("no-barrel-index"));
    assert.ok(rules.has("prefer-structured-clone"));
    assert.ok(rules.has("no-feature-components-dir"));
    assert.ok(rules.has("no-generic-vue-suffix"));
    assert.ok(rules.has("vue-script-setup-ts"));
    assert.ok(rules.has("no-scoped-apply"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("audit-file-budget enforces line caps, depth caps, and CSS token namespaces", () => {
  const longVue = Array.from({ length: 12 }, (_, i) => `<div>${i}</div>`).join("\n");
  const root = makeTempRepo({
    "src/BigView.vue": longVue,
    "src/styles/tokens.css": ":root { --color-fg: #111; --rogue-var: 1px; }\n",
    "backend/a/b/c/deep.rs": "pub fn deep() {}\n",
  });
  try {
    const result = runFileBudgetAudit({
      root,
      targets: [
        { path: "src", maxDepth: null },
        { path: "backend", maxDepth: 2 },
      ],
      lineLimits: { ".vue": 10, ".rs": 350 },
      cssTokenRules: [{ file: "src/styles/tokens.css", allowedPattern: "^--color-" }],
    });
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("max-file-lines"));
    assert.ok(rules.has("max-nesting-depth"));
    assert.ok(rules.has("css-token-namespace"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("audit-module-layout catches Rust sibling file/dir, single-file mod.rs, and non-test #[path]", () => {
  const root = makeTempRepo({
    "crates/src/billing.rs": "pub fn a() {}\n",
    "crates/src/billing/mod.rs": "pub fn b() {}\n",
    "crates/src/lonely/mod.rs": "pub fn only() {}\n",
    "crates/src/loader.rs": '#[path = "other.rs"]\nmod other;\n',
    "crates/src/good_test.rs": '#[cfg(test)]\n#[path = "tests/good.rs"]\nmod tests;\n',
  });
  try {
    const result = runModuleLayoutAudit({
      root,
      lang: "rust",
      rustRoots: ["crates/src"],
    });
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("rust-sibling-file-dir"));
    assert.ok(rules.has("rust-single-file-mod-dir"));
    assert.ok(rules.has("rust-non-test-path-attr"));
    assert.equal(result.findings.some((f) => f.file.includes("good_test.rs")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
