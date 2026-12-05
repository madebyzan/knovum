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
import { runDocsIntegrityCheck } from "../scripts/check-docs-integrity.mjs";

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

test("default preset warns on Card.vue/utils/barrels without breaking Nuxt composables or DDD domain dirs", () => {
  const root = makeTempRepo({
    "src/index.ts": "export const pkg = true;\n",
    "src/composables/use-auth.ts": "export const useAuth = () => true;\n",
    "src/domain/order-policy.ts": "export const ok = true;\n",
    "src/utils/format-date.ts": "export const fmt = () => '';\n",
    "src/features/billing/InvoiceCard.vue": '<script setup lang="ts">\nconst ok = true;\n</script>\n<template>{{ ok }}</template>\n',
    "src/features/billing/__tests__/InvoiceCard.spec.ts": "export {};\n",
  });
  try {
    const defaultRun = runFrontendStructureAudit({ root, src: "src" });
    const errors = defaultRun.findings.filter((f) => f.severity === "error");
    const warns = defaultRun.findings.filter((f) => f.severity === "warn");
    assert.deepEqual(errors, []);
    const warnRules = new Set(warns.map((f) => f.rule));
    assert.ok(warnRules.has("no-catchall-dir"));
    assert.ok(warnRules.has("no-generic-vue-suffix"));

    // Strict modular preset promotes warnings to errors and enforces composables/domain bans.
    const strictRun = runFrontendStructureAudit({ root, src: "src", preset: "strict-modular" });
    const strictRules = new Set(strictRun.findings.filter((f) => f.severity === "error").map((f) => f.rule));
    assert.ok(strictRules.has("no-strict-banned-dir"));
    assert.ok(strictRules.has("no-barrel-index"));
    assert.ok(strictRules.has("no-generic-vue-suffix"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("CLI exits 2 cleanly on invalid custom regex and exits 1 on hard defects", () => {
  const root = makeTempRepo({
    "src/bad.ts": "export const clone = JSON.parse(JSON.stringify({}));\n",
    "bad-config.json": JSON.stringify({
      frontendStructure: { customPatternRules: [{ id: "broken", pattern: "[unclosed" }] },
    }),
  });
  try {
    const badRegex = spawnSync(
      process.execPath,
      [structureScript, "--root", root, "--config", "bad-config.json"],
      { encoding: "utf8" },
    );
    assert.equal(badRegex.status, 2);

    const defect = spawnSync(process.execPath, [structureScript, "--root", root, "--format", "json"], {
      encoding: "utf8",
    });
    assert.equal(defect.status, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("audit-file-budget auto-discovers monorepo packages/*/src and enforces line caps", () => {
  const longVue = Array.from({ length: 12 }, (_, i) => `<div>${i}</div>`).join("\n");
  const root = makeTempRepo({
    "packages/web/src/BigView.vue": longVue,
  });
  try {
    const result = runFileBudgetAudit({ root, lineLimits: { ".vue": 10 } });
    assert.equal(result.checkedFiles, 1);
    assert.equal(result.findings[0].rule, "max-file-lines");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("audit-module-layout allows Rust 2018 foo.rs+foo/ by default, forbids under strict-modular, and allows Python __future__", () => {
  const root = makeTempRepo({
    "crates/app/src/billing.rs": "pub mod sub;\n",
    "crates/app/src/billing/sub.rs": "pub fn run() {}\n",
    "crates/app/src/lonely/mod.rs": "pub fn only() {}\n",
    "crates/app/src/loader.rs": '#[path = "other.rs"]\nmod other;\n',
    "python/src/pkg/__init__.py": '"""Pkg."""\nfrom __future__ import annotations\n',
  });
  try {
    const defaultRes = runModuleLayoutAudit({ root, lang: "all" });
    const defaultRules = new Set(defaultRes.findings.map((f) => f.rule));
    assert.equal(defaultRules.has("rust-sibling-file-dir"), false);
    assert.ok(defaultRules.has("rust-single-file-mod-dir"));
    assert.ok(defaultRules.has("rust-non-test-path-attr"));
    assert.equal(defaultRules.has("python-init-reexport"), false);

    const strictRes = runModuleLayoutAudit({ root, lang: "rust", preset: "strict-modular" });
    assert.ok(strictRes.findings.some((f) => f.rule === "rust-sibling-file-dir"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("check-docs-integrity skips inline code links, decodes URL spaces, and catches real broken links & retired terms", () => {
  const root = makeTempRepo({
    "docs/guide file.md": "# Guide\n",
    "README.md": [
      "Syntax example: `[text](does-not-exist.md)`.",
      "Real link: [Guide](docs/guide%20file.md) and `src/app.ts`.",
    ].join("\n"),
    "docs/broken.md": "See [Missing](missing.md) and old-alias.\n",
    "src/app.ts": "export const ok = true;\n",
  });
  try {
    const result = runDocsIntegrityCheck({
      root,
      bannedTerms: [{ term: "old-alias", replacement: "new-alias" }],
    });
    assert.equal(result.findings.some((f) => f.file === "README.md"), false);
    const kinds = result.findings.map((f) => f.kind).sort();
    assert.deepEqual(kinds, ["broken-link", "retired-term"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
