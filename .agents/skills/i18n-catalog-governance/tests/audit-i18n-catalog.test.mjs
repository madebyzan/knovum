import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { runI18nCatalogAudit } from "../scripts/audit-i18n-catalog.mjs";

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-catalog-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("passes on valid BCP-47 multi-locale catalog with matching placeholders, plurals, and source calls", () => {
  const root = makeTempRepo({
    "src/locales/en/common.json": JSON.stringify({
      save: "Save",
      itemCount: "{count} item | {count} items",
    }),
    "src/locales/ru/common.json": JSON.stringify({
      save: "Сохранить",
      itemCount: "{count} элемент | {count} элемента | {count} элементов",
    }),
    "src/App.vue": '<template><button>{{ $t("common.save") }}{{ $t("common.itemCount", { count: 2 }) }}</button></template>\n',
  });

  try {
    const result = runI18nCatalogAudit({ root, localesDir: "src/locales", srcDir: "src" });
    assert.deepEqual(result.findings, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("catches missing keys, placeholder mismatches, bad Russian plurals, and overlapping dynamic prefixes", () => {
  const root = makeTempRepo({
    "src/locales/en/settings/ai.json": JSON.stringify({
      title: "AI",
      extra: "Extra",
      count: "{count} model | {count} models",
    }),
    "src/locales/ru/settings/ai.json": JSON.stringify({
      title: "ИИ",
      count: "{n} модель | {n} моделей",
    }),
    "src/App.ts": 'export const a = t("settings.ai.title") + t("settings.ai.missing");\n',
  });

  try {
    const result = runI18nCatalogAudit({
      root,
      localesDir: "src/locales",
      srcDir: "src",
      dynamicKeyPrefixes: ["settings.", "settings.ai."],
    });
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("missing-locale-key"));
    assert.ok(rules.has("placeholder-mismatch"));
    assert.ok(rules.has("plural-form-count"));
    assert.ok(rules.has("missing-static-key"));
    assert.ok(rules.has("invalid-dynamic-prefix"));
    assert.ok(rules.has("overlapping-dynamic-prefix"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("catches unused dead keys and invalid BCP-47 locale directory casing", () => {
  const root = makeTempRepo({
    "src/locales/en/common.json": JSON.stringify({
      save: "Save",
      orphanKey: "Never used",
    }),
    "src/locales/zh-cn/common.json": JSON.stringify({
      save: "保存",
      orphanKey: "未使用",
    }),
    "src/App.ts": 'export const label = t("common.save");\n',
  });

  try {
    const result = runI18nCatalogAudit({ root, localesDir: "src/locales", srcDir: "src" });
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("unused-locale-key"));
    assert.ok(rules.has("bcp47-locale-casing"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
