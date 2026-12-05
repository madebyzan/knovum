import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { runTestSelectorAudit } from "../scripts/audit-test-selectors.mjs";

const scriptPath = fileURLToPath(new URL("../scripts/audit-test-selectors.mjs", import.meta.url));

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "test-selector-audit-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("ignores comments, string literals with parens, and valid structural selectors", () => {
  const root = makeTempRepo({
    "src/App.test.ts": [
      "// wrapper.findAll('button').find((b) => b.text() === 'Save')",
      'const msg = "foo).text()";',
      'const btn = wrapper.find(\'[data-testid="save-btn"]\');',
      'expect(btn.text()).toBe("Save");',
    ].join("\n"),
  });

  try {
    const result = runTestSelectorAudit({ root, dirs: ["src"] });
    assert.equal(result.checkedFiles, 1);
    assert.deepEqual(result.findings, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("catches rendered-text lookups even with parens inside strings, avoids nested double-count, and detects E2E text selectors", () => {
  const root = makeTempRepo({
    "src/Panel.test.ts": [
      'const a = wrapper.findAll("button").find((b) => b.text().includes("Save (beta)"));',
      'const b = rows.filter((r) => r.findAll("span").filter((s) => s.html().includes("x")).length > 0);',
    ].join("\n"),
    "tests/e2e/flow.spec.ts": [
      'await page.locator("text=Settings").click();',
      'await page.locator("button:has-text(\'Confirm\')").click();',
      'await browser.$("//button[text()=\'Delete\']").click();',
    ].join("\n"),
  });

  try {
    const result = runTestSelectorAudit({ root, dirs: ["src", "tests"] });
    assert.equal(result.countsByFile["src/Panel.test.ts"], 2);
    assert.equal(result.countsByFile["tests/e2e/flow.spec.ts"], 3);
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("text-based-selector"));
    assert.ok(rules.has("e2e-text-selector"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("enforces inline ignore reasons and detects unused ignore directives", () => {
  const root = makeTempRepo({
    "src/Exempt.test.ts": [
      "// selector-guard-ignore: third-party widget renders no data-testid",
      'const ok = buttons.find((b) => b.text() === "OK");',
      "// selector-guard-ignore",
      'const missingReason = buttons.find((b) => b.text() === "Bad");',
      "// selector-guard-ignore: stale exemption",
      'const clean = wrapper.find(\'[aria-label="close"]\');',
    ].join("\n"),
  });

  try {
    const result = runTestSelectorAudit({ root, dirs: ["src"] });
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("missing-ignore-reason"));
    assert.ok(rules.has("text-based-selector"));
    assert.ok(rules.has("unused-ignore-directive"));
    assert.equal(result.countsByFile["src/Exempt.test.ts"], 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("ratchets baseline down on stale entries and refuses silent increases without --allow-increase", () => {
  const root = makeTempRepo({
    "src/Legacy.test.ts": 'const a = buttons.find((b) => b.text() === "One");\n',
    "selector-baseline.json": JSON.stringify({
      version: 1,
      files: {
        "src/Legacy.test.ts": 2,
        "src/Deleted.test.ts": 1,
      },
    }),
  });

  try {
    const check = spawnSync(
      process.execPath,
      [scriptPath, "--root", root, "--dirs", "src", "--baseline", "selector-baseline.json", "--format", "json"],
      { encoding: "utf8" },
    );
    assert.equal(check.status, 1);
    const parsed = JSON.parse(check.stdout);
    assert.equal(parsed.findings.filter((f) => f.rule === "stale-baseline").length, 2);

    const tighten = spawnSync(
      process.execPath,
      [scriptPath, "--root", root, "--dirs", "src", "--baseline", "selector-baseline.json", "--update-baseline"],
      { encoding: "utf8" },
    );
    assert.equal(tighten.status, 0);
    const updated = JSON.parse(fs.readFileSync(path.join(root, "selector-baseline.json"), "utf8"));
    assert.deepEqual(updated.files, { "src/Legacy.test.ts": 1 });

    // Adding a second lookup must be refused by --update-baseline without --allow-increase.
    fs.writeFileSync(
      path.join(root, "src/Legacy.test.ts"),
      [
        'const a = buttons.find((b) => b.text() === "One");',
        'const b = buttons.find((b) => b.text() === "Two");',
      ].join("\n"),
    );
    const refused = spawnSync(
      process.execPath,
      [scriptPath, "--root", root, "--dirs", "src", "--baseline", "selector-baseline.json", "--update-baseline"],
      { encoding: "utf8" },
    );
    assert.equal(refused.status, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
