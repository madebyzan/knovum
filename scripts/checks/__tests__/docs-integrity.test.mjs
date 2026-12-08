import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { runDocsIntegrityCheck } from "../docs-integrity.mjs";

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "knovum-docs-audit-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("catches broken relative links, dead backtick paths, and retired terms", () => {
  const root = makeTempRepo({
    "src/app/main.ts": "export {};\n",
    "docs/guide.md": [
      "See [missing](./missing.md) and `src/app/main.ts` and `src/app/deleted.ts`.",
      "Do not reference legacy-term.",
    ].join("\n"),
  });
  try {
    const report = runDocsIntegrityCheck({
      root,
      docs: ["docs"],
      pathRoots: ["src"],
      bannedTerms: ["legacy-term"],
    });
    const joined = report.findings.map((finding) => finding.message).join("\n");
    assert.ok(joined.includes("missing.md"));
    assert.ok(joined.includes("src/app/deleted.ts"));
    assert.ok(joined.includes("legacy-term"));
    assert.equal(joined.includes("src/app/main.ts"), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
