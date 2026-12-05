import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { runDepPolicyAudit } from "../scripts/audit-dep-policy.mjs";

function makeTempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dep-policy-test-"));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("passes when packages, deny.toml, lockfiles, licenses, and cooldown policy comply", () => {
  const root = makeTempRepo({
    "package.json": JSON.stringify({
      dependencies: {
        mermaid: "12.4.0",
        "@tiptap/core": "3.35.1",
        "@tiptap/pm": "3.35.1",
      },
    }),
    "deny.toml": [
      "[advisories]",
      "ignore = [",
      '  { id = "RUSTSEC-2026-0001", reason = "unaffected path; retired on upstream bump" },',
      "]",
    ].join("\n"),
    "pnpm-lock.yaml": "lockfileVersion: '9.0'\n",
    "pnpm-workspace.yaml": "minimumReleaseAge: 4320\n",
    LICENSE: "MIT License\n",
    "python/LICENSE": "MIT License\n",
  });

  try {
    const result = runDepPolicyAudit({
      root,
      bannedPackages: ["eslint"],
      exactPinnedPackages: ["mermaid"],
      alignedGroups: ["@tiptap/"],
      requiredLockfiles: ["pnpm-lock.yaml"],
      licenseMirrors: ["python/LICENSE"],
      requireMinimumReleaseAge: true,
    });
    assert.deepEqual(result.findings, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("catches banned packages, loose pins, misaligned groups, bare RUSTSEC ignores, and license drift", () => {
  const root = makeTempRepo({
    "package.json": JSON.stringify({
      dependencies: {
        mermaid: "^12.4.0",
        "@tiptap/core": "3.35.1",
        "@tiptap/pm": "3.35.0",
      },
      devDependencies: {
        eslint: "^9.0.0",
      },
    }),
    "deny.toml": '[advisories]\nignore = [\n  "RUSTSEC-2026-0999",\n]\n',
    LICENSE: "MIT License\n",
    "python/LICENSE": "Apache-2.0\n",
  });

  try {
    const result = runDepPolicyAudit({
      root,
      bannedPackages: ["eslint"],
      exactPinnedPackages: ["mermaid"],
      alignedGroups: ["@tiptap/"],
      requiredLockfiles: ["pnpm-lock.yaml"],
      licenseMirrors: ["python/LICENSE"],
      requireMinimumReleaseAge: true,
    });
    const rules = new Set(result.findings.map((f) => f.rule));
    assert.ok(rules.has("banned-package"));
    assert.ok(rules.has("exact-pin-required"));
    assert.ok(rules.has("aligned-group-version"));
    assert.ok(rules.has("deny-ignore-requires-reason"));
    assert.ok(rules.has("missing-lockfile"));
    assert.ok(rules.has("license-mirror-mismatch"));
    assert.ok(rules.has("missing-release-age-cooldown"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
