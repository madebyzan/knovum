import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { runDocsIntegrityCheck } from "../scripts/check-docs-integrity.mjs";

const scriptPath = fileURLToPath(new URL("../scripts/check-docs-integrity.mjs", import.meta.url));

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docs-integrity-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("passes on valid links, existing code paths, and fenced code examples", () => {
  const root = makeTempRepo({
    "README.md": "See [Architecture](docs/architecture.md) and `src/app.ts`.\n",
    "docs/architecture.md": [
      "# Architecture",
      "Back to [README](../README.md).",
      "```markdown",
      "Ignored [broken](does-not-exist.md) and `src/missing.ts` and LEGACY_TERM",
      "```",
    ].join("\n"),
    "src/app.ts": "export const ok = true;\n",
  });

  try {
    const result = runDocsIntegrityCheck({
      root,
      bannedTerms: ["LEGACY_TERM"],
    });
    assert.equal(result.checkedFiles, 2);
    assert.deepEqual(result.findings, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("reports broken links, missing backtick paths, and retired terms via CLI JSON", () => {
  const root = makeTempRepo({
    "docs/guide.md": "See [Missing](missing.md), `src/deleted.ts`, and old-alias.\n",
    "docs-guard.json": JSON.stringify({
      docs: ["docs"],
      bannedTerms: [{ term: "old-alias", replacement: "new-alias" }],
    }),
  });

  try {
    const run = spawnSync(
      process.execPath,
      [scriptPath, "--root", root, "--config", "docs-guard.json", "--format", "json"],
      { encoding: "utf8" },
    );
    assert.equal(run.status, 1);
    const parsed = JSON.parse(run.stdout);
    const kinds = parsed.findings.map((item) => item.kind).sort();
    assert.deepEqual(kinds, ["broken-link", "missing-path", "retired-term"]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("respects allowBannedInFiles for canonical glossary files", () => {
  const root = makeTempRepo({
    "docs/glossary.md": "| Canonical | Retired |\n| --- | --- |\n| billing | old-billing |\n",
    "docs/overview.md": "Use billing.\n",
  });

  try {
    const result = runDocsIntegrityCheck({
      root,
      bannedTerms: ["old-billing"],
      allowBannedInFiles: ["docs/glossary.md"],
    });
    assert.deepEqual(result.findings, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
