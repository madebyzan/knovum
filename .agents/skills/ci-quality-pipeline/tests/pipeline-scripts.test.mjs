import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { runWorkflowAudit } from "../scripts/audit-github-workflows.mjs";
import { resolveCommand, runPhasedChecks } from "../scripts/run-phased-checks.mjs";

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-pipeline-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("resolveCommand adapts local binaries for Windows and POSIX", () => {
  const posix = resolveCommand({ localBin: "oxlint", args: ["."] }, "/repo", "linux");
  assert.deepEqual(posix, [path.join("/repo", "node_modules", ".bin", "oxlint"), ["."]]);

  const win = resolveCommand({ localBin: "oxlint", args: ["."] }, "C:\\repo", "win32");
  assert.equal(win[1][0], "/d");
  assert.equal(win[1][1], "/c");
  assert.ok(win[1][2].endsWith("oxlint.cmd"));
});

test("runPhasedChecks short-circuits later phases when an earlier phase fails", async () => {
  const report = await runPhasedChecks({
    root: process.cwd(),
    phases: [
      [{ name: "fail-fast-phase", commands: [{ node: ["-e", "process.exit(1)"] }] }],
      [{ name: "should-not-run", commands: [{ node: ["-e", "process.exit(0)"] }] }],
    ],
  });
  assert.equal(report.passed, false);
  assert.equal(report.stages.length, 1);
  assert.equal(report.stages[0].name, "fail-fast-phase");
});

test("audit-github-workflows flags missing permissions, floating refs, and PR advisory audits", () => {
  const root = makeTempRepo({
    ".github/workflows/good.yml": [
      "name: Quality",
      "on: [pull_request]",
      "permissions:",
      "  contents: read",
      "jobs:",
      "  lint:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: actions/checkout@v4",
      "      - run: cargo deny check licenses",
    ].join("\n"),
    ".github/workflows/bad.yml": [
      "name: Bad PR",
      "on:",
      "  pull_request:",
      "jobs:",
      "  audit:",
      "    runs-on: ubuntu-latest",
      "    steps:",
      "      - uses: actions/checkout@main",
      "      - run: pnpm audit --prod",
    ].join("\n"),
  });

  try {
    const result = runWorkflowAudit({ root });
    assert.equal(result.checkedFiles, 2);
    const badRules = new Set(result.findings.filter((f) => f.file.endsWith("bad.yml")).map((f) => f.rule));
    assert.ok(badRules.has("explicit-token-permissions"));
    assert.ok(badRules.has("no-floating-action-ref"));
    assert.ok(badRules.has("pr-deterministic-gate"));
    assert.equal(result.findings.some((f) => f.file.endsWith("good.yml")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
