import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { runI18nCatalogAudit } from "../scripts/audit-i18n-catalog.mjs";

const catalogScript = fileURLToPath(new URL("../scripts/audit-i18n-catalog.mjs", import.meta.url));

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-catalog-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("supports single-file catalogs, preserves strings containing '//', ignores non-plural pipe titles, and skips commented-out t() calls", () => {
  const root = makeTempRepo({
    "locales/en.json": JSON.stringify({
      pageTitle: "Settings | MyApp",
      itemCount: "{count} item | {count} items",
    }),
    "locales/ru.json": JSON.stringify({
      pageTitle: "Настройки | MyApp",
      itemCount: "{count} элемент | {count} элемента | {count} элементов",
    }),
    "src/App.vue": [
      "<!-- {{ $t('deleted.oldKey') }} -->",
      '<script setup lang="ts">',
      '// t("also.deleted")',
      'const sep = "a//b"; const title = t("pageTitle");',
      'const count = t("itemCount", { count: 2 });',
      "</script>",
    ].join("\n"),
  });

  try {
    const result = runI18nCatalogAudit({ root, localesDir: "locales", srcDir: "src" });
    assert.equal(result.mode, "single-file");
    assert.deepEqual(result.findings, []);

    const badFmt = spawnSync(
      process.execPath,
      [catalogScript, "--root", root, "--locales-dir", "locales", "--format", "yaml"],
      {
        encoding: "utf8",
      },
    );
    assert.equal(badFmt.status, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("catches missing keys, placeholder mismatches, bad Russian plurals, dead keys, BCP-47 casing, and overlapping dynamic prefixes", () => {
  const root = makeTempRepo({
    "src/locales/en/common.json": JSON.stringify({
      orphanKey: "Dead",
    }),
    "src/locales/ru/common.json": JSON.stringify({}),
    "src/locales/zh-cn/common.json": JSON.stringify({
      orphanKey: "死键",
    }),
    "src/locales/en/settings/ai.json": JSON.stringify({
      title: "AI",
      count: "{count} model | {count} models",
    }),
    "src/locales/ru/settings/ai.json": JSON.stringify({
      title: "ИИ",
      count: "{n} модель | {n} моделей",
    }),
    "src/locales/zh-cn/settings/ai.json": JSON.stringify({
      title: "AI",
      count: "{count} 个模型",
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
    assert.ok(rules.has("bcp47-locale-casing"));
    assert.ok(rules.has("missing-locale-key"));
    assert.ok(rules.has("placeholder-mismatch"));
    assert.ok(rules.has("plural-form-count"));
    assert.ok(rules.has("missing-static-key"));
    assert.ok(rules.has("unused-locale-key"));
    assert.ok(rules.has("invalid-dynamic-prefix"));
    assert.ok(rules.has("overlapping-dynamic-prefix"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
