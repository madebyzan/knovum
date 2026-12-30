import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { runFrontendAudit } from "../frontend-audit.mjs";

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "knovum-frontend-audit-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("passes on clean Knovum frontend layout and ignores commented JSON clone", () => {
  const root = makeTempRepo({
    "src/features/spaces/presentation/SpaceCanvas.vue":
      '<script setup lang="ts">\n// Avoid JSON.parse(JSON.stringify(x))\nconst ok = true;\n</script>\n<template><div>{{ ok }}</div></template>\n',
    "src/foundation/secrets/secret-store.ts": 'export const key = "plugin:secrets|get";\n',
  });
  try {
    const auditReport = runFrontendAudit({ root });
    assert.equal(auditReport.checkedFiles, 2);
    assert.deepEqual(auditReport.violations, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("catches vague result filenames, oversized Vue SFC, catch-all dirs, HTML5 DnD, raw secrets IPC, and unauthorized localStorage", () => {
  const oversizedVue = [
    '<script setup lang="ts">',
    ...Array.from({ length: 15 }, (_, i) => `const v${i} = ${i};`),
    "</script>",
    '<template><div draggable="true">hi</div></template>',
  ].join("\n");

  const root = makeTempRepo({
    "src/utils/index.ts": 'export const x = invokeCommand<unknown>("a"); localStorage.getItem("k");\n',
    "src/features/spaces/search-result.ts": "export const found = true;\n",
    "src/features/spaces/search-result/query-builder.ts": "export const build = () => true;\n",
    "src/features/spaces/presentation/SearchResult.vue":
      '<script setup lang="ts">\nconst ok = true;\n</script>\n<template>{{ ok }}</template>\n',
    "src/features/spaces/presentation/BigView.vue": oversizedVue,
    "src/features/spaces/leak.ts": 'export const cmd = "plugin:secrets|set";\n',
    "src/features/spaces/raw-omit.ts": 'export type Draft = Omit<{ id: string; title: string }, "id">;\n',
  });
  try {
    const auditReport = runFrontendAudit({ root, maxVueLines: 10 });
    const joined = auditReport.violations.join("\n");
    assert.ok(joined.includes("junk-drawer"));
    assert.ok(joined.includes("barrel index.ts"));
    assert.ok(joined.includes("search-result.ts"));
    assert.ok(joined.includes("sibling file and directory"));
    assert.ok(joined.includes("SearchResult.vue"));
    assert.ok(joined.includes("invokeCommand<unknown>"));
    assert.ok(joined.includes("localStorage is confined"));
    assert.ok(joined.includes("non-blank lines (max 10)"));
    assert.ok(joined.includes("HTML5 Drag-and-Drop is forbidden"));
    assert.ok(joined.includes("plugin:secrets|* calls are confined"));
    assert.ok(joined.includes("raw Omit<T, K> does not validate keys"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("rejects pure-type model files across naming styles while allowing domain model files with runtime logic", () => {
  const pureTypeBody = "export interface PureShape { readonly id: string; }\n";
  const root = makeTempRepo({
    "src/features/spaces/pure-shape-model.ts": pureTypeBody,
    "src/features/spaces/model.ts": pureTypeBody,
    "src/features/spaces/PureShapeModel.ts": pureTypeBody,
    "src/features/spaces/domain-item-model.ts":
      "export interface DomainItem { readonly id: string; }\nexport function hasDomainItem(v: DomainItem) { return Boolean(v.id); }\n",
  });
  try {
    const auditReport = runFrontendAudit({ root });
    const roleViolations = auditReport.violations.filter((v) => v.includes("violates role integrity"));
    assert.equal(roleViolations.length, 3);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("guards browser-extension/src module naming conventions", () => {
  const root = makeTempRepo({
    "src/app/main.ts": "export const ok = true;\n",
    "browser-extension/src/publishing/metrics/types.ts": "export type Metric = string;\n",
    "browser-extension/src/publishing/composer/topic-helpers.ts": "export const pick = () => true;\n",
    "browser-extension/src/publishing/metrics/metrics-contract.ts": "export type Metric = string;\n",
  });
  try {
    const auditReport = runFrontendAudit({ root });
    const joined = auditReport.violations.join("\n");
    assert.ok(joined.includes("browser-extension/src/publishing/metrics/types.ts"));
    assert.ok(joined.includes("browser-extension/src/publishing/composer/topic-helpers.ts"));
    assert.equal(joined.includes("metrics-contract.ts"), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
