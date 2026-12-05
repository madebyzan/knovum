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
const layoutScript = fileURLToPath(new URL("../scripts/audit-module-layout.mjs", import.meta.url));
const docsScript = fileURLToPath(new URL("../scripts/check-docs-integrity.mjs", import.meta.url));

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "arch-guardrails-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("default preset supports React PascalCase .tsx, ignores commented JSON clone, and warns without breaking Nuxt/DDD dirs", () => {
  const root = makeTempRepo({
    "src/index.ts": "export const pkg = true;\n",
    "src/components/Button.tsx": "export function Button() { return null; }\n",
    "src/composables/use-auth.ts":
      "// Avoid JSON.parse(JSON.stringify(x))\nexport const useAuth = () => true;\n",
    "src/domain/order-policy.ts": "export const ok = true;\n",
    "src/utils/format-date.ts": "export const fmt = () => '';\n",
    "src/features/billing/InvoiceCard.vue":
      '<script setup lang="ts">\nconst ok = true;\n</script>\n<template>{{ ok }}</template>\n',
    "src/features/billing/__tests__/myHelper.test.ts": "export {};\n",
  });
  try {
    const defaultRun = runFrontendStructureAudit({ root, src: "src" });
    const errors = defaultRun.findings.filter((f) => f.severity === "error");
    const warns = defaultRun.findings.filter((f) => f.severity === "warn");
    assert.deepEqual(errors, []);
    assert.equal(
      defaultRun.findings.some((f) => f.file.endsWith("Button.tsx")),
      false,
    );
    const warnRules = new Set(warns.map((f) => f.rule));
    assert.ok(warnRules.has("no-catchall-dir"));
    assert.ok(warnRules.has("no-generic-vue-suffix"));
    assert.ok(warnRules.has("test-filename"));

    const strictRun = runFrontendStructureAudit({ root, src: "src", preset: "strict-modular" });
    const strictRules = new Set(strictRun.findings.filter((f) => f.severity === "error").map((f) => f.rule));
    assert.ok(strictRules.has("no-strict-banned-dir"));
    assert.ok(strictRules.has("no-barrel-index"));
    assert.ok(strictRules.has("no-generic-vue-suffix"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("CLI exits 2 on invalid custom regex or invalid --format and exits 1 on hard defects", () => {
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
      {
        encoding: "utf8",
      },
    );
    assert.equal(badRegex.status, 2);

    const badFmt = spawnSync(process.execPath, [structureScript, "--root", root, "--format", "yaml"], {
      encoding: "utf8",
    });
    assert.equal(badFmt.status, 2);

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

test("audit-module-layout allows standard Python __init__.py re-exports by default, enforces under strict-modular, and supports --config", () => {
  const root = makeTempRepo({
    "guardrails.json": JSON.stringify({ moduleLayout: { preset: "strict-modular" } }),
    "crates/app/src/billing.rs": "pub mod sub;\n",
    "crates/app/src/billing/sub.rs": "pub fn run() {}\n",
    "crates/app/src/lonely/mod.rs": "pub fn only() {}\n",
    "crates/app/src/loader.rs": '#[path = "other.rs"]\nmod other;\n',
    "python/src/pkg/__init__.py": '"""Pkg."""\nfrom .client import Client\n__all__ = ["Client"]\n',
  });
  try {
    const defaultRes = runModuleLayoutAudit({ root, lang: "all" });
    const defaultRules = new Set(defaultRes.findings.map((f) => f.rule));
    assert.equal(defaultRules.has("rust-sibling-file-dir"), false);
    assert.equal(defaultRules.has("python-init-reexport"), false);
    assert.ok(defaultRules.has("rust-single-file-mod-dir"));
    assert.ok(defaultRules.has("rust-non-test-path-attr"));

    const cliStrict = spawnSync(
      process.execPath,
      [layoutScript, "--root", root, "--config", "guardrails.json", "--format", "json"],
      { encoding: "utf8" },
    );
    assert.equal(cliStrict.status, 1);
    const strictRules = new Set(JSON.parse(cliStrict.stdout).findings.map((f) => f.rule));
    assert.ok(strictRules.has("rust-sibling-file-dir"));
    assert.ok(strictRules.has("python-init-reexport"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("check-docs-integrity strips indented fenced code blocks, enforces banned-term word boundaries, and validates --format", () => {
  const root = makeTempRepo({
    "docs/guide file.md": "# Guide\n",
    "README.md": [
      "1. Example:",
      "   ```markdown",
      "   [broken-in-fence](does-not-exist.md) and `src/fake.ts`",
      "   ```",
      "Syntax example: `[text](does-not-exist.md)`.",
      "Real link: [Guide](docs/guide%20file.md) and `src/app.ts`.",
      "Safe compound word: foobar.",
    ].join("\n"),
    "docs/broken.md": [
      "See [Missing](missing.md) and foo.",
      "Generated: `python/.venv/bin/python` and `src-tauri/target/debug/app`.",
      "Real missing: `src/missing.ts`.",
    ].join("\n"),
    "src/app.ts": "export const ok = true;\n",
  });
  try {
    const result = runDocsIntegrityCheck({
      root,
      pathRoots: ["src", "docs", "python", "src-tauri"],
      bannedTerms: [{ term: "foo", replacement: "bar" }],
    });
    assert.equal(
      result.findings.some((f) => f.file === "README.md"),
      false,
    );
    const kinds = result.findings.map((f) => f.kind).toSorted();
    assert.deepEqual(kinds, ["broken-link", "missing-path", "retired-term"]);
    assert.equal(
      result.findings.some((f) => f.kind === "missing-path" && f.target === "src/missing.ts"),
      true,
    );
    assert.equal(
      result.findings.some((f) => f.target?.includes(".venv") || f.target?.includes("/target/")),
      false,
    );

    const badFmt = spawnSync(process.execPath, [docsScript, "--root", root, "--format", "xml"], {
      encoding: "utf8",
    });
    assert.equal(badFmt.status, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
